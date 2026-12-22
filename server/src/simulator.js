import { computeScorecard, getNextDeliveryContext } from './cricketEngine.js';

function pickWeighted(items) {
  const total = items.reduce((acc, item) => acc + item.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Generates a realistic cricket delivery for the given context.
 * Supports optional admin overrides for deterministic testing.
 */
export function buildSimulatedDelivery(context, override = null) {
  const legalInOver = context.legalInCurrentOver;
  let outcome;

  if (override && typeof override === 'object') {
    const extraType = override.extraType || null;
    const isLegal = extraType !== 'wide' && extraType !== 'noball';
    const runsOffBat = Number(override.runsOffBat ?? (extraType ? 0 : override.runs ?? 0));
    const extraRuns = Number(
      override.extraRuns ?? (extraType === 'wide' || extraType === 'noball' ? 1 : extraType ? 1 : 0)
    );
    const isWicket = Boolean(override.isWicket);
    outcome = {
      isLegal,
      runsOffBat: Math.max(0, Math.min(6, runsOffBat)),
      extraType,
      extraRuns: Math.max(0, extraRuns),
      isWicket,
      wicketType: isWicket ? override.wicketType || 'caught' : null,
      fielder: isWicket ? override.fielder || randomFrom(context.bowlingSquad) : null,
      dismissedBatter: isWicket ? override.dismissedBatter || context.batter : null,
    };
  } else {
    // Realistic T20 delivery probability distribution (~8.3 RPO, ~1 wicket every 20 balls)
    const choice = pickWeighted([
      { kind: 'dot', weight: 28 },
      { kind: 'single', weight: 32 },
      { kind: 'two', weight: 10 },
      { kind: 'three', weight: 2 },
      { kind: 'four', weight: 11 },
      { kind: 'six', weight: 6 },
      { kind: 'wicket', weight: 4.5 },
      { kind: 'wide', weight: 3.5 },
      { kind: 'noball', weight: 1.2 },
      { kind: 'legbye', weight: 1.3 },
      { kind: 'bye', weight: 0.5 },
    ]);

    switch (choice.kind) {
      case 'dot':
        outcome = { isLegal: true, runsOffBat: 0, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'single':
        outcome = { isLegal: true, runsOffBat: 1, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'two':
        outcome = { isLegal: true, runsOffBat: 2, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'three':
        outcome = { isLegal: true, runsOffBat: 3, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'four':
        outcome = { isLegal: true, runsOffBat: 4, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'six':
        outcome = { isLegal: true, runsOffBat: 6, extraType: null, extraRuns: 0, isWicket: false };
        break;
      case 'wide':
        outcome = { isLegal: false, runsOffBat: 0, extraType: 'wide', extraRuns: 1, isWicket: false };
        break;
      case 'noball':
        outcome = {
          isLegal: false,
          runsOffBat: pickWeighted([
            { v: 0, weight: 40 },
            { v: 1, weight: 30 },
            { v: 4, weight: 20 },
            { v: 6, weight: 10 },
          ]).v,
          extraType: 'noball',
          extraRuns: 1,
          isWicket: false,
        };
        break;
      case 'legbye':
        outcome = { isLegal: true, runsOffBat: 0, extraType: 'legbye', extraRuns: 1, isWicket: false };
        break;
      case 'bye':
        outcome = { isLegal: true, runsOffBat: 0, extraType: 'bye', extraRuns: 1, isWicket: false };
        break;
      case 'wicket': {
        const wicketType = pickWeighted([
          { v: 'caught', weight: 52 },
          { v: 'bowled', weight: 22 },
          { v: 'lbw', weight: 12 },
          { v: 'run out', weight: 8 },
          { v: 'stumped', weight: 6 },
        ]).v;
        const fielders = context.bowlingSquad.filter((p) => p !== context.bowler);
        outcome = {
          isLegal: true,
          runsOffBat: 0,
          extraType: null,
          extraRuns: 0,
          isWicket: true,
          wicketType,
          dismissedBatter: context.batter,
          fielder: wicketType === 'bowled' || wicketType === 'lbw' ? null : randomFrom(fielders),
        };
        break;
      }
      default:
        outcome = { isLegal: true, runsOffBat: 0, extraType: null, extraRuns: 0, isWicket: false };
    }
  }

  const ballInOver = outcome.isLegal ? legalInOver + 1 : Math.max(1, legalInOver);
  const totalRuns = outcome.runsOffBat + outcome.extraRuns;

  return {
    innings: context.innings,
    over: context.over,
    ballInOver,
    isLegal: outcome.isLegal,
    battingTeam: context.battingTeam,
    bowlingTeam: context.bowlingTeam,
    batter: context.batter,
    nonStriker: context.nonStriker,
    bowler: context.bowler,
    runsOffBat: outcome.runsOffBat,
    extraType: outcome.extraType,
    extraRuns: outcome.extraRuns,
    totalRuns,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType || null,
    dismissedBatter: outcome.dismissedBatter || null,
    fielder: outcome.fielder || null,
  };
}

/**
 * Always-live simulator service driving `demo` match (looping forever with monotonic seq).
 */
export function createSimulator({ repo, matchService, intervalMs = 2500, pauseMs = 12000 }) {
  let timer = null;
  let pausedUntil = 0;
  let running = false;

  async function tick(matchId = 'demo') {
    if (Date.now() < pausedUntil) return null;
    try {
      const match = repo.getMatch(matchId);
      if (!match) return null;

      const cycleBalls = repo.getCycleBalls(match.id, match.currentCycle);
      const context = getNextDeliveryContext(match, cycleBalls);

      if (context.matchCompleted) {
        // Brief pause to display result & innings summaries, then start a fresh match cycle
        // while keeping `seq` strictly monotonically increasing forever!
        const nextToss = {
          winner: Math.random() < 0.5 ? match.teamAShort : match.teamBShort,
          decision: Math.random() < 0.5 ? 'bat' : 'bowl',
        };
        pausedUntil = Date.now() + pauseMs;
        setTimeout(() => {
          const updated = repo.startNextCycle(match.id, nextToss);
          if (updated) {
            const freshScorecard = computeScorecard(updated, [], []);
            matchService.publishEvent(match.id, {
              type: 'match_reset',
              matchId: match.id,
              cycle: updated.currentCycle,
              lastSeq: updated.lastSeq,
              scorecard: freshScorecard,
            });
          }
        }, Math.min(pauseMs - 500, 10000));
        return null;
      }

      return await matchService.simulateBall(match.id, null);
    } catch (err) {
      console.error('[simulator] tick error:', err.message);
      return null;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      timer = setInterval(() => {
        tick('demo');
      }, intervalMs);
      timer.unref?.();
    },

    stop() {
      running = false;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },

    isRunning() {
      return running;
    },

    async step(matchId = 'demo', override = null) {
      return matchService.simulateBall(matchId, override);
    },
  };
}
