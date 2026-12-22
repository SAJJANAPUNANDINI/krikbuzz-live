export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function bucketForRuns(runs) {
  const n = Number(runs || 0);
  if (n <= 5) return '0-5';
  if (n <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  const predIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (predIdx === -1 || actualIdx === -1) {
    return { actualRuns, actualBucket, points: 0 };
  }
  const diff = Math.abs(predIdx - actualIdx);
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualRuns, actualBucket, points };
}

/**
 * Validates whether a fan can still submit a prediction for (innings, over).
 * Locked as soon as ANY ball has been bowled in that over (or the over/innings has passed).
 */
export function validatePredictionWindow(match, scorecard, { innings, over, bucket }) {
  const inn = Number(innings);
  const ov = Number(over);

  if (!Number.isInteger(inn) || (inn !== 1 && inn !== 2)) {
    return { ok: false, status: 400, error: 'Innings must be 1 or 2' };
  }
  if (!Number.isInteger(ov) || ov < 1 || ov > match.oversPerInnings) {
    return {
      ok: false,
      status: 400,
      error: `Over must be an integer between 1 and ${match.oversPerInnings}`,
    };
  }
  if (!PREDICTION_BUCKETS.includes(bucket)) {
    return {
      ok: false,
      status: 400,
      error: `Bucket must be one of: ${PREDICTION_BUCKETS.join(', ')}`,
    };
  }
  if (scorecard.phase === 'completed') {
    return { ok: false, status: 409, error: 'Match is already completed; predictions are locked' };
  }

  const inningsState = scorecard.innings.find((i) => i.innings === inn);
  if (inningsState) {
    if (inningsState.completed) {
      return { ok: false, status: 409, error: `Innings ${inn} is already completed` };
    }
    const startedOver = inningsState.overSummaries.find((o) => o.over === ov);
    if (startedOver) {
      return {
        ok: false,
        status: 409,
        error: `Over ${ov} of innings ${inn} has already started and is locked`,
      };
    }
  } else if (inn < scorecard.currentInnings) {
    return { ok: false, status: 409, error: `Innings ${inn} has already finished` };
  }

  return { ok: true, innings: inn, over: ov, bucket };
}

/**
 * Checks if any over just completed and scores all pending predictions for it.
 * Returns list of scored events so the caller can broadcast updates + leaderboard.
 */
export function scoreCompletedOvers(repo, match, scorecard) {
  const scoredEvents = [];

  for (const innState of scorecard.innings) {
    for (const ovSummary of innState.overSummaries) {
      if (!ovSummary.completed) continue;
      const pending = repo.getPendingPredictionsForOver(
        match.id,
        match.currentCycle,
        innState.innings,
        ovSummary.over
      );
      if (pending.length === 0) continue;

      const results = [];
      for (const pred of pending) {
        const outcome = scorePrediction(pred.bucket, ovSummary.runs);
        const updated = repo.markPredictionScored(pred.id, outcome);
        results.push({ ...updated, userName: pred.userName });
      }

      scoredEvents.push({
        matchId: match.id,
        innings: innState.innings,
        over: ovSummary.over,
        actualRuns: ovSummary.runs,
        actualBucket: bucketForRuns(ovSummary.runs),
        scored: results,
      });
    }
  }

  return scoredEvents;
}
