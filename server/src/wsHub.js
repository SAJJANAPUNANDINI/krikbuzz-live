import { WebSocketServer, WebSocket } from 'ws';
import { computeScorecard } from './cricketEngine.js';

function safeSend(ws, data) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(typeof data === 'string' ? data : JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/**
 * WebSocket Hub at /ws?matchId=<id>&since=<seq>
 *
 * Guarantees:
 * - Every ball message is JSON with `"type": "ball"` and strictly increasing integer `"seq"`.
 * - Reconnecting clients receive EVERY missed ball (`seq > since`), in exact ascending order,
 *   BEFORE any live ball, with per-socket queueing and deduplication to prevent gaps or duplicates.
 * - Heartbeat ping/pong cleans up dropped mobile connections.
 */
export function createWsHub({ server, repo, pubsub }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map(); // matchId -> { clients: Set<clientCtx>, unsubscribe: fn }

  function ensureRoom(matchId) {
    if (rooms.has(matchId)) return rooms.get(matchId);

    const clients = new Set();
    const unsubscribe = pubsub.subscribe(matchId, (event) => {
      const serialized = JSON.stringify(event);
      for (const client of clients) {
        if (client.ws.readyState !== WebSocket.OPEN) continue;

        if (client.state === 'replaying') {
          client.liveQueue.push(event);
          continue;
        }

        if (event.type === 'ball') {
          if (typeof event.seq === 'number' && event.seq <= client.lastSentSeq) {
            continue;
          }
          client.lastSentSeq = event.seq;
        }

        safeSend(client.ws, serialized);
      }
    });

    const room = { clients, unsubscribe };
    rooms.set(matchId, room);
    return room;
  }

  function removeClient(matchId, client) {
    const room = rooms.get(matchId);
    if (!room) return;
    room.clients.delete(client);
    if (room.clients.size === 0) {
      room.unsubscribe();
      rooms.delete(matchId);
    }
  }

  function replayAndPromote(match, client, sinceSeq) {
    try {
      // 1. Fetch all missed balls strictly after sinceSeq (in ascending seq order)
      const missedBalls = repo.getBallsSince(match.id, sinceSeq, 2000);
      for (const ball of missedBalls) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        if (ball.seq <= client.lastSentSeq) continue;

        safeSend(client.ws, {
          type: 'ball',
          ...ball,
          seq: ball.seq,
          replayed: true,
        });
        client.lastSentSeq = ball.seq;
      }

      // 2. Drain any live events that arrived while replaying, deduplicating balls by seq
      while (client.liveQueue.length > 0) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        const queued = client.liveQueue.shift();
        if (queued.type === 'ball') {
          if (typeof queued.seq === 'number' && queued.seq <= client.lastSentSeq) {
            continue;
          }
          client.lastSentSeq = queued.seq;
        }
        safeSend(client.ws, queued);
      }

      // 3. Send compact sync snapshot so client UI immediately has accurate scorecard, summaries, leaderboard
      const latestMatch = repo.getMatch(match.id);
      const cycleBalls = repo.getCycleBalls(latestMatch.id, latestMatch.currentCycle);
      const summaries = repo.getInningsSummaries(latestMatch.id, latestMatch.currentCycle);
      const scorecard = computeScorecard(latestMatch, cycleBalls, summaries);
      const leaderboard = repo.getLeaderboard(latestMatch.id, 25);

      safeSend(client.ws, {
        type: 'sync',
        matchId: latestMatch.id,
        replayedCount: missedBalls.length,
        lastSeq: Math.max(client.lastSentSeq, latestMatch.lastSeq),
        scorecard,
        leaderboard,
      });

      // 4. Promote to live fan-out
      client.state = 'live';
    } catch (err) {
      console.error('[wsHub] replay error:', err.message);
      safeSend(client.ws, { type: 'error', message: 'Failed to replay missed deliveries' });
      client.state = 'live';
    }
  }

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const matchId = reqUrl.searchParams.get('matchId') || 'demo';
    const rawSince = reqUrl.searchParams.get('since');
    const parsedSince = rawSince !== null && rawSince !== '' ? Number(rawSince) : null;

    const match = repo.getMatch(matchId);
    if (!match) {
      safeSend(ws, { type: 'error', message: `Match not found: ${matchId}` });
      ws.close(1008, 'Match not found');
      return;
    }

    // If client explicitly sends `since=<seq>`, replay every ball after that seq.
    // If client connects fresh without `since`, start from latest seq (no firehose of old balls).
    const startSeq =
      parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0
        ? Math.floor(parsedSince)
        : match.lastSeq;

    const client = {
      ws,
      state: 'replaying',
      lastSentSeq: startSeq,
      liveQueue: [],
      isAlive: true,
    };

    const room = ensureRoom(matchId);
    room.clients.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      // Allow lightweight client ping messages over JSON
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'ping') {
          safeSend(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => removeClient(matchId, client));
    ws.on('error', () => removeClient(matchId, client));

    // Synchronously replay missed balls before any live ball arrives
    if (parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0) {
      replayAndPromote(match, client, startSeq);
    } else {
      const cycleBalls = repo.getCycleBalls(match.id, match.currentCycle);
      const summaries = repo.getInningsSummaries(match.id, match.currentCycle);
      const scorecard = computeScorecard(match, cycleBalls, summaries);
      const leaderboard = repo.getLeaderboard(match.id, 25);

      safeSend(ws, {
        type: 'sync',
        matchId: match.id,
        replayedCount: 0,
        lastSeq: match.lastSeq,
        scorecard,
        leaderboard,
      });
      client.state = 'live';
    }
  });

  // Heartbeat to drop stale connections cleanly
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 25000);
  heartbeat.unref?.();

  return {
    wss,

    connectedClients(matchId = null) {
      if (matchId) return rooms.get(matchId)?.clients.size || 0;
      let total = 0;
      for (const room of rooms.values()) total += room.clients.size;
      return total;
    },

    close() {
      clearInterval(heartbeat);
      for (const room of rooms.values()) {
        room.unsubscribe();
        for (const client of room.clients) {
          client.ws.close(1001, 'Server shutting down');
        }
      }
      rooms.clear();
      wss.close();
    },
  };
}
