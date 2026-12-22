import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { createAuthMiddleware, hashPassword, signToken, verifyPassword } from './auth.js';
import { computeScorecard, getNextDeliveryContext } from './cricketEngine.js';
import { scoreCompletedOvers, validatePredictionWindow } from './predictions.js';
import { buildSimulatedDelivery } from './simulator.js';
import { SlidingWindowRateLimiter } from './rateLimiter.js';

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Shared match domain service used by both REST routes and the live ball simulator.
 */
export function createMatchService({ repo, pubsub, ai }) {
  function getScorecardSnapshot(matchId) {
    const match = repo.getMatch(matchId);
    if (!match) return null;
    const cycleBalls = repo.getCycleBalls(match.id, match.currentCycle);
    const summaries = repo.getInningsSummaries(match.id, match.currentCycle);
    return { match, cycleBalls, summaries, scorecard: computeScorecard(match, cycleBalls, summaries) };
  }

  function publishEvent(matchId, event) {
    pubsub.publish(matchId, event);
  }

  async function simulateBall(matchId, override = null) {
    const match = repo.getMatch(matchId);
    if (!match) {
      const err = new Error(`Match not found: ${matchId}`);
      err.status = 404;
      throw err;
    }

    const cycleBalls = repo.getCycleBalls(match.id, match.currentCycle);
    const context = getNextDeliveryContext(match, cycleBalls);

    if (context.matchCompleted) {
      // Allow admin explicit reset OR start next cycle smoothly
      if (override?.reset) {
        const updated = repo.startNextCycle(match.id, override.toss || match.toss);
        const freshScorecard = computeScorecard(updated, [], []);
        publishEvent(match.id, {
          type: 'match_reset',
          matchId: match.id,
          cycle: updated.currentCycle,
          lastSeq: updated.lastSeq,
          scorecard: freshScorecard,
        });
        return { reset: true, match: updated, scorecard: freshScorecard };
      }
      const err = new Error('Match is already completed');
      err.status = 409;
      throw err;
    }

    // 1. Build and persist ball synchronously with strictly increasing seq
    const delivery = buildSimulatedDelivery(context, override);
    const savedBall = repo.appendBall(match.id, {
      ...delivery,
      cycle: match.currentCycle,
      commentary: null,
      commentarySource: null,
    });

    if (match.status === 'upcoming') {
      repo.updateMatchStatus(match.id, 'live');
    }

    // 2. Recompute exact scorecard from stored balls
    const updatedCycleBalls = [...cycleBalls, savedBall];
    const existingSummaries = repo.getInningsSummaries(match.id, match.currentCycle);
    const updatedMatch = repo.getMatch(match.id);
    const scorecard = computeScorecard(updatedMatch, updatedCycleBalls, existingSummaries);

    // 3. Publish live ball IMMEDIATELY (AI commentary NEVER blocks the live feed!)
    publishEvent(match.id, {
      type: 'ball',
      ...savedBall,
      seq: savedBall.seq,
      scorecard,
    });

    // 4. Score predictions for any over that just completed & broadcast live leaderboard
    const scoredEvents = scoreCompletedOvers(repo, updatedMatch, scorecard);
    if (scoredEvents.length > 0) {
      const leaderboard = repo.getLeaderboard(match.id, 50);
      for (const ev of scoredEvents) {
        publishEvent(match.id, {
          type: 'prediction_scored',
          ...ev,
          leaderboard,
        });
      }
    }

    // 5. Generate AI commentary asynchronously in the background (non-blocking M6a)
    Promise.resolve()
      .then(async () => {
        const scoreText = `${scorecard.battingTeam} ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs})`;
        const commentary = await ai.generateBallCommentary(savedBall, { scoreText });
        repo.updateBallCommentary(match.id, savedBall.seq, commentary.text, commentary.source);
        publishEvent(match.id, {
          type: 'commentary',
          matchId: match.id,
          seq: savedBall.seq,
          commentary: commentary.text,
          commentarySource: commentary.source,
        });
      })
      .catch((err) => {
        console.error('[ai] commentary error:', err.message);
      });

    // 6. Generate AI innings summary with 3 highlights when an innings completes (G2)
    const innState = scorecard.innings.find((i) => i.innings === savedBall.innings);
    const alreadySummarized = existingSummaries.some((s) => s.innings === savedBall.innings);
    if (innState && innState.completed && !alreadySummarized) {
      Promise.resolve()
        .then(async () => {
          const generated = await ai.generateInningsSummary(updatedMatch, innState);
          const saved = repo.saveInningsSummary({
            matchId: match.id,
            cycle: updatedMatch.currentCycle,
            innings: savedBall.innings,
            summary: generated.summary,
            highlights: generated.highlights,
            source: generated.source,
          });
          publishEvent(match.id, {
            type: 'innings_summary',
            matchId: match.id,
            summary: saved,
          });
        })
        .catch((err) => {
          console.error('[ai] innings summary error:', err.message);
        });
    }

    return {
      ball: savedBall,
      scorecard,
      scoredEvents,
    };
  }

  return {
    getScorecardSnapshot,
    publishEvent,
    simulateBall,
  };
}

export function createApp({ config, repo, pubsub, ai, matchService, wsHub }) {
  const app = express();
  const auth = createAuthMiddleware({ repo, jwtSecret: config.jwtSecret });

  // Rate limit: 5 chat messages per 10 seconds per user (M5)
  const chatLimiter = new SlidingWindowRateLimiter({
    maxRequests: 5,
    windowMs: 10_000,
    redisClient: pubsub.redisClient || null,
    prefix: 'krikbuzz:chat:',
  });

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: false,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  // =======================================================================
  // Health & Info
  // =======================================================================
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      instanceId: config.instanceId,
      pubsub: pubsub.mode,
      aiProvider: ai.providerName(),
      wsClients: wsHub ? wsHub.connectedClients() : 0,
      timestamp: new Date().toISOString(),
    });
  });

  // =======================================================================
  // Auth (M1)
  // =======================================================================
  app.post('/api/auth/signup', (req, res) => {
    const { email, password, name } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
    }

    const existing = repo.findUserByEmail(email, false);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // Security: role is ALWAYS forced to 'fan' on public signup
    const user = repo.createUser({
      email,
      name,
      passwordHash: hashPassword(password),
      role: 'fan',
    });

    const token = signToken(
      { sub: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      config.tokenTtlSeconds
    );

    return res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!isValidEmail(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userWithHash = repo.findUserByEmail(email, true);
    if (!userWithHash || !verifyPassword(password, userWithHash.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = {
      id: userWithHash.id,
      email: userWithHash.email,
      name: userWithHash.name,
      role: userWithHash.role,
      createdAt: userWithHash.createdAt,
    };

    const token = signToken(
      { sub: user.id, email: user.email, role: user.role, name: user.name },
      config.jwtSecret,
      config.tokenTtlSeconds
    );

    return res.status(200).json({ token, user });
  });

  app.get('/api/auth/me', auth.requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // =======================================================================
  // Matches & Live Feed (M2)
  // =======================================================================
  app.get('/api/matches', (_req, res) => {
    const matches = repo.listMatches().map((match) => {
      const cycleBalls = repo.getCycleBalls(match.id, match.currentCycle);
      const summaries = repo.getInningsSummaries(match.id, match.currentCycle);
      const scorecard = computeScorecard(match, cycleBalls, summaries);
      return {
        id: match.id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        teamAShort: match.teamAShort,
        teamBShort: match.teamBShort,
        venue: match.venue,
        format: match.format,
        oversPerInnings: match.oversPerInnings,
        status: match.status,
        currentCycle: match.currentCycle,
        lastSeq: match.lastSeq,
        scorecard,
      };
    });
    res.json({ matches });
  });

  app.get('/api/matches/:id', (req, res) => {
    const snap = matchService.getScorecardSnapshot(req.params.id);
    if (!snap) {
      return res.status(404).json({ error: 'Match not found' });
    }
    res.json({
      match: snap.match,
      scorecard: snap.scorecard,
      summaries: snap.summaries,
    });
  });

  app.get('/api/matches/:id/balls', (req, res) => {
    const match = repo.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const sinceParam = req.query.since;
    const since = sinceParam !== undefined ? Number(sinceParam) : 0;
    const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
    const limit = req.query.limit ? Number(req.query.limit) : 1000;
    const balls = repo.getBallsSince(match.id, safeSince, limit);
    res.json({ balls, lastSeq: match.lastSeq });
  });

  // =======================================================================
  // Predictions & Leaderboard (M4)
  // =======================================================================
  app.get('/api/matches/:id/predictions', auth.requireAuth, (req, res) => {
    const match = repo.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const predictions = repo.getUserPredictions(match.id, req.user.id, null);
    res.json({ predictions });
  });

  app.post('/api/matches/:id/predictions', auth.requireAuth, (req, res) => {
    const snap = matchService.getScorecardSnapshot(req.params.id);
    if (!snap) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const validation = validatePredictionWindow(snap.match, snap.scorecard, req.body || {});
    if (!validation.ok) {
      return res.status(validation.status).json({ error: validation.error });
    }

    try {
      const prediction = repo.createPrediction({
        matchId: snap.match.id,
        cycle: snap.match.currentCycle,
        userId: req.user.id,
        innings: validation.innings,
        over: validation.over,
        bucket: validation.bucket,
      });

      return res.status(201).json({ prediction });
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed')) {
        return res.status(409).json({
          error: `You have already submitted a prediction for innings ${validation.innings}, over ${validation.over}`,
        });
      }
      console.error('[predictions] error:', err);
      return res.status(500).json({ error: 'Failed to save prediction' });
    }
  });

  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const match = repo.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const leaderboard = repo.getLeaderboard(match.id, 50);
    res.json({ leaderboard });
  });

  // =======================================================================
  // Fan Chat with Rate Limit (5/10s) & AI Moderation -> 422 (M5)
  // =======================================================================
  app.get('/api/matches/:id/chat', (req, res) => {
    const match = repo.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 50)));
    const messages = repo.getRecentChatMessages(match.id, limit);
    res.json({ messages });
  });

  app.post('/api/matches/:id/chat', auth.requireAuth, async (req, res) => {
    const match = repo.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ error: 'Chat message text is required' });
    }
    if (text.length > 400) {
      return res.status(400).json({ error: 'Chat message must be 400 characters or fewer' });
    }

    // 1. Sliding-window rate limit: 5 messages per 10 seconds per user
    const rl = await chatLimiter.consume(`${req.user.id}`);
    if (!rl.allowed) {
      res.set('Retry-After', String(Math.ceil(rl.retryAfterMs / 1000)));
      return res.status(429).json({
        error: 'Rate limit exceeded: maximum 5 messages per 10 seconds',
        retryAfterMs: rl.retryAfterMs,
      });
    }

    // 2. AI moderation check -> HTTP 422 on abusive/spam messages
    const moderation = await ai.moderateChat(text);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: moderation.reason || 'Message blocked by AI moderation',
        moderationSource: moderation.source,
      });
    }

    // 3. Persist & broadcast in real time
    const message = repo.createChatMessage({
      matchId: match.id,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
    });

    matchService.publishEvent(match.id, {
      type: 'chat',
      ...message,
    });

    return res.status(201).json({ message });
  });

  // =======================================================================
  // Ask the Match — Grounded AI Q&A (M6b)
  // =======================================================================
  app.post('/api/matches/:id/ask', auth.optionalAuth, async (req, res) => {
    const snap = matchService.getScorecardSnapshot(req.params.id);
    if (!snap) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) {
      return res.status(400).json({ error: 'Question is required' });
    }
    if (question.length > 300) {
      return res.status(400).json({ error: 'Question must be 300 characters or fewer' });
    }

    const result = await ai.askTheMatch(question, snap.match, snap.scorecard, snap.cycleBalls);
    return res.json(result);
  });

  // =======================================================================
  // Admin Simulate Endpoint (M1 / Contract)
  // =======================================================================
  app.post('/api/matches/:id/simulate', auth.requireRole('admin'), async (req, res) => {
    try {
      const countRaw = Number(req.body?.count ?? 1);
      const count = Math.max(1, Math.min(30, Number.isFinite(countRaw) ? Math.floor(countRaw) : 1));
      const override = req.body?.override || (req.body?.reset ? { reset: true, toss: req.body.toss } : null);

      const results = [];
      for (let i = 0; i < count; i++) {
        const stepResult = await matchService.simulateBall(req.params.id, i === 0 ? override : null);
        results.push(stepResult);
        if (stepResult.reset) break;
      }

      const last = results[results.length - 1];
      return res.status(201).json({
        simulated: results.length,
        ball: last?.ball || null,
        reset: Boolean(last?.reset),
        scorecard: last?.scorecard || null,
        balls: results.map((r) => r.ball).filter(Boolean),
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message || 'Simulation failed' });
    }
  });

  // Serve built React SPA if present
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir, { index: false }));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[api] unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
