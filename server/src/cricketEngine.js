/**
 * Pure deterministic cricket scoring & state engine.
 * Single source of truth for scoreboards, stats, overs, partnerships, and AI fact sheets.
 */

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Math.floor(legalBalls || 0));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcStrikeRate(runs, ballsFaced) {
  if (!ballsFaced || ballsFaced <= 0) return 0;
  return Number(((runs * 100) / ballsFaced).toFixed(2));
}

export function calcEconomy(runsConceded, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runsConceded * 6) / legalBalls).toFixed(2));
}

export function getInningsTeams(match, innings) {
  const tossWinnerIsA = match.toss?.winner === match.teamAShort;
  const tossWinnerBattedFirst = match.toss?.decision === 'bat';
  const aBatsFirst = (tossWinnerIsA && tossWinnerBattedFirst) || (!tossWinnerIsA && !tossWinnerBattedFirst);

  if (innings === 1) {
    return aBatsFirst
      ? { battingTeam: match.teamAShort, battingTeamName: match.teamA, bowlingTeam: match.teamBShort, bowlingTeamName: match.teamB, battingSquad: match.squadA, bowlingSquad: match.squadB }
      : { battingTeam: match.teamBShort, battingTeamName: match.teamB, bowlingTeam: match.teamAShort, bowlingTeamName: match.teamA, battingSquad: match.squadB, bowlingSquad: match.squadA };
  }
  return aBatsFirst
    ? { battingTeam: match.teamBShort, battingTeamName: match.teamB, bowlingTeam: match.teamAShort, bowlingTeamName: match.teamA, battingSquad: match.squadB, bowlingSquad: match.squadA }
    : { battingTeam: match.teamAShort, battingTeamName: match.teamA, bowlingTeam: match.teamBShort, bowlingTeamName: match.teamB, battingSquad: match.squadA, bowlingSquad: match.squadB };
}

function createEmptyInnings(match, inningsNum) {
  const teams = getInningsTeams(match, inningsNum);
  return {
    innings: inningsNum,
    battingTeam: teams.battingTeam,
    battingTeamName: teams.battingTeamName,
    bowlingTeam: teams.bowlingTeam,
    bowlingTeamName: teams.bowlingTeamName,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    totalDeliveries: 0,
    overs: '0.0',
    runRate: 0,
    extras: { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 },
    batters: [],
    bowlers: [],
    fallOfWickets: [],
    overSummaries: [],
    currentOver: [],
    currentBatter: teams.battingSquad[0],
    currentNonStriker: teams.battingSquad[1],
    currentBowler: teams.bowlingSquad[teams.bowlingSquad.length - 1],
    currentPartnership: { runs: 0, balls: 0, batterA: teams.battingSquad[0], batterB: teams.battingSquad[1] },
    completed: false,
    completedOvers: [],
  };
}

export function ballToken(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extraRuns > 1 ? `${ball.extraRuns}wd` : 'wd';
  if (ball.extraType === 'noball') return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'nb';
  if (ball.extraType === 'bye') return `${ball.extraRuns}b`;
  if (ball.extraType === 'legbye') return `${ball.extraRuns}lb`;
  return String(ball.runsOffBat);
}

export function computeInningsStats(match, inningsNum, inningsBalls, target = null) {
  const state = createEmptyInnings(match, inningsNum);
  const batterMap = new Map();
  const bowlerMap = new Map();
  const overMap = new Map();

  function getOrCreateBatter(name) {
    if (!batterMap.has(name)) {
      batterMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        order: batterMap.size + 1,
      });
    }
    return batterMap.get(name);
  }

  function getOrCreateBowler(name) {
    if (!bowlerMap.has(name)) {
      bowlerMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noballs: 0,
        economy: 0,
      });
    }
    return bowlerMap.get(name);
  }

  let partnerRuns = 0;
  let partnerBalls = 0;
  let partnerA = state.currentBatter;
  let partnerB = state.currentNonStriker;

  for (const ball of inningsBalls) {
    state.runs += ball.totalRuns;
    state.totalDeliveries += 1;
    if (ball.isLegal) {
      state.legalBalls += 1;
    }

    // Extras accounting
    if (ball.extraType === 'wide') {
      state.extras.wides += ball.extraRuns;
      state.extras.total += ball.extraRuns;
    } else if (ball.extraType === 'noball') {
      state.extras.noballs += ball.extraRuns;
      state.extras.total += ball.extraRuns;
    } else if (ball.extraType === 'bye') {
      state.extras.byes += ball.extraRuns;
      state.extras.total += ball.extraRuns;
    } else if (ball.extraType === 'legbye') {
      state.extras.legbyes += ball.extraRuns;
      state.extras.total += ball.extraRuns;
    }

    // Batter stats
    const striker = getOrCreateBatter(ball.batter);
    getOrCreateBatter(ball.nonStriker);
    if (ball.extraType !== 'wide') {
      striker.balls += 1;
    }
    striker.runs += ball.runsOffBat;
    if (ball.runsOffBat === 4) striker.fours += 1;
    if (ball.runsOffBat === 6) striker.sixes += 1;

    // Bowler stats
    const bowler = getOrCreateBowler(ball.bowler);
    const chargedToBowler =
      ball.extraType === 'bye' || ball.extraType === 'legbye' ? 0 : ball.totalRuns;
    bowler.runsConceded += chargedToBowler;
    if (ball.isLegal) {
      bowler.legalBalls += 1;
    }
    if (ball.extraType === 'wide') bowler.wides += 1;
    if (ball.extraType === 'noball') bowler.noballs += 1;

    // Over tracking
    if (!overMap.has(ball.over)) {
      overMap.set(ball.over, {
        over: ball.over,
        bowler: ball.bowler,
        runs: 0,
        bowlerRuns: 0,
        wickets: 0,
        legalBalls: 0,
        tokens: [],
        completed: false,
      });
    }
    const overRec = overMap.get(ball.over);
    overRec.runs += ball.totalRuns;
    overRec.bowlerRuns += chargedToBowler;
    if (ball.isLegal) overRec.legalBalls += 1;
    if (ball.isWicket) overRec.wickets += 1;
    overRec.tokens.push(ballToken(ball));

    // Partnership
    partnerRuns += ball.totalRuns;
    if (ball.isLegal) partnerBalls += 1;
    partnerA = ball.batter;
    partnerB = ball.nonStriker;

    // Wicket
    if (ball.isWicket) {
      state.wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outBatter = getOrCreateBatter(outName);
      outBatter.isOut = true;
      if (ball.wicketType === 'bowled') {
        outBatter.dismissal = `b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'lbw') {
        outBatter.dismissal = `lbw b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'caught') {
        outBatter.dismissal = ball.fielder ? `c ${ball.fielder} b ${ball.bowler}` : `c & b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'stumped') {
        outBatter.dismissal = `st ${ball.fielder || 'wk'} b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'run out') {
        outBatter.dismissal = ball.fielder ? `run out (${ball.fielder})` : 'run out';
      } else {
        outBatter.dismissal = ball.wicketType || 'out';
        bowler.wickets += 1;
      }

      state.fallOfWickets.push({
        wicket: state.wickets,
        runs: state.runs,
        overs: formatOvers(state.legalBalls),
        batter: outName,
        bowler: ball.bowler,
        wicketType: ball.wicketType || 'out',
        seq: ball.seq,
      });

      partnerRuns = 0;
      partnerBalls = 0;
    }

    state.currentBatter = ball.batter;
    state.currentNonStriker = ball.nonStriker;
    state.currentBowler = ball.bowler;
  }

  // Finalize overs & maidens
  const overSummaries = Array.from(overMap.values()).sort((a, b) => a.over - b.over);
  const completedOvers = [];
  for (const ov of overSummaries) {
    if (ov.legalBalls >= 6) {
      ov.completed = true;
      completedOvers.push(ov.over);
      if (ov.bowlerRuns === 0) {
        const b = bowlerMap.get(ov.bowler);
        if (b) b.maidens += 1;
      }
    }
  }

  const maxLegalBalls = (match.oversPerInnings || 20) * 6;
  const reachedTarget = target !== null && state.runs >= target;
  state.completed = state.wickets >= 10 || state.legalBalls >= maxLegalBalls || reachedTarget;

  // If innings completed mid-over (all out or target chased), mark final over complete for display
  if (state.completed && overSummaries.length > 0) {
    const lastOv = overSummaries[overSummaries.length - 1];
    if (!lastOv.completed) {
      lastOv.completed = true;
      if (!completedOvers.includes(lastOv.over)) completedOvers.push(lastOv.over);
    }
  }

  state.overs = formatOvers(state.legalBalls);
  state.runRate = calcRunRate(state.runs, state.legalBalls);
  state.batters = Array.from(batterMap.values())
    .sort((a, b) => a.order - b.order)
    .map((b) => ({ ...b, strikeRate: calcStrikeRate(b.runs, b.balls) }));
  state.bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: calcEconomy(bw.runsConceded, bw.legalBalls),
  }));
  state.overSummaries = overSummaries;
  state.completedOvers = completedOvers;
  state.currentOver = overSummaries.length > 0 ? overSummaries[overSummaries.length - 1].tokens : [];
  state.currentPartnership = {
    runs: partnerRuns,
    balls: partnerBalls,
    batterA: partnerA,
    batterB: partnerB,
  };

  return state;
}

export function computeScorecard(match, cycleBalls = [], summaries = []) {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = computeInningsStats(match, 1, inn1Balls, null);
  const target = inn1.completed || inn2Balls.length > 0 ? inn1.runs + 1 : null;
  const inn2 = inn2Balls.length > 0 || inn1.completed ? computeInningsStats(match, 2, inn2Balls, target) : null;

  const activeInnings = inn2 && (inn1.completed || inn2Balls.length > 0) ? inn2 : inn1;
  const maxLegalBalls = (match.oversPerInnings || 20) * 6;

  let matchPhase = 'upcoming';
  let resultText = null;
  let requiredRuns = null;
  let ballsRemaining = null;
  let requiredRunRate = null;

  if (cycleBalls.length === 0) {
    matchPhase = match.status === 'live' ? 'live' : 'upcoming';
  } else if (!inn1.completed) {
    matchPhase = 'live';
  } else if (inn1.completed && (!inn2 || inn2Balls.length === 0)) {
    matchPhase = 'innings_break';
  } else if (inn2 && !inn2.completed) {
    matchPhase = 'live';
    requiredRuns = Math.max(0, target - inn2.runs);
    ballsRemaining = Math.max(0, maxLegalBalls - inn2.legalBalls);
    requiredRunRate = ballsRemaining > 0 ? Number(((requiredRuns * 6) / ballsRemaining).toFixed(2)) : 0;
  } else if (inn2 && inn2.completed) {
    matchPhase = 'completed';
    if (inn2.runs >= target) {
      const wicketsLeft = 10 - inn2.wickets;
      resultText = `${inn2.battingTeamName} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.runs === inn1.runs) {
      resultText = 'Match tied';
    } else {
      const runMargin = inn1.runs - inn2.runs;
      resultText = `${inn1.battingTeamName} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
    }
  }

  // Next predictable over (the upcoming over that has zero balls yet)
  const startedOversInActive = new Set(activeInnings.overSummaries.map((o) => o.over));
  const currentOverNum =
    activeInnings.overSummaries.length > 0
      ? activeInnings.overSummaries[activeInnings.overSummaries.length - 1].over
      : 0;
  let nextPredictable = null;
  if (matchPhase !== 'completed') {
    if (matchPhase === 'innings_break') {
      nextPredictable = { innings: 2, over: 1 };
    } else {
      let candidateOver = Math.max(1, currentOverNum);
      if (startedOversInActive.has(candidateOver)) {
        candidateOver += 1;
      }
      if (candidateOver <= match.oversPerInnings) {
        nextPredictable = { innings: activeInnings.innings, over: candidateOver };
      } else if (activeInnings.innings === 1) {
        nextPredictable = { innings: 2, over: 1 };
      }
    }
  }

  // Top scorer & best bowler across match
  const allBatters = [...inn1.batters, ...(inn2 ? inn2.batters : [])].map((b) => ({
    ...b,
    team: inn1.batters.includes(b) ? inn1.battingTeam : inn2?.battingTeam,
  }));
  const allBowlers = [...inn1.bowlers, ...(inn2 ? inn2.bowlers : [])].map((bw) => ({
    ...bw,
    team: inn1.bowlers.includes(bw) ? inn1.bowlingTeam : inn2?.bowlingTeam,
  }));

  const topScorer =
    allBatters.length > 0
      ? [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
      : null;

  const bestBowler =
    allBowlers.length > 0
      ? [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0]
      : null;

  // Last 12 balls for quick ticker
  const recentBalls = cycleBalls.slice(-12).reverse();
  const lastBall = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null;

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    format: match.format,
    oversPerInnings: match.oversPerInnings,
    cycle: match.currentCycle,
    lastSeq: match.lastSeq,
    toss: match.toss,
    phase: matchPhase,
    resultText,
    currentInnings: activeInnings.innings,
    runs: activeInnings.runs,
    wickets: activeInnings.wickets,
    legalBalls: activeInnings.legalBalls,
    overs: activeInnings.overs,
    runRate: activeInnings.runRate,
    battingTeam: activeInnings.battingTeam,
    battingTeamName: activeInnings.battingTeamName,
    bowlingTeam: activeInnings.bowlingTeam,
    bowlingTeamName: activeInnings.bowlingTeamName,
    target,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    currentOverTokens: activeInnings.currentOver,
    currentBatter: activeInnings.currentBatter,
    currentNonStriker: activeInnings.currentNonStriker,
    currentBowler: activeInnings.currentBowler,
    currentPartnership: activeInnings.currentPartnership,
    topScorer,
    bestBowler,
    nextPredictable,
    innings: inn2 ? [inn1, inn2] : [inn1],
    summaries,
    lastBall,
    recentBalls,
  };
}

/**
 * Determine next ball's batter/non-striker/bowler/over/ballInOver context given existing cycle balls.
 */
export function getNextDeliveryContext(match, cycleBalls) {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = computeInningsStats(match, 1, inn1Balls, null);
  const innings = inn1.completed ? 2 : 1;
  const currentBalls = innings === 1 ? inn1Balls : inn2Balls;
  const target = innings === 2 ? inn1.runs + 1 : null;
  const state = innings === 1 ? inn1 : computeInningsStats(match, 2, inn2Balls, target);

  if (innings === 2 && state.completed) {
    return { matchCompleted: true, innings, state, inn1 };
  }

  const teams = getInningsTeams(match, innings);
  const overNum = Math.floor(state.legalBalls / 6) + 1;
  const legalInCurrentOver = state.legalBalls % 6;

  // Determine striker / non-striker from previous ball or openers
  let batter = teams.battingSquad[0];
  let nonStriker = teams.battingSquad[1];
  const usedBatters = new Set([batter, nonStriker]);

  if (currentBalls.length > 0) {
    for (const b of currentBalls) {
      usedBatters.add(b.batter);
      usedBatters.add(b.nonStriker);
    }
    const prev = currentBalls[currentBalls.length - 1];
    batter = prev.batter;
    nonStriker = prev.nonStriker;

    // Handle strike rotation from previous ball
    if (prev.isWicket) {
      const nextBatter = teams.battingSquad.find((name) => !usedBatters.has(name)) || null;
      if (prev.dismissedBatter === prev.nonStriker) {
        nonStriker = nextBatter || nonStriker;
      } else {
        batter = nextBatter || batter;
      }
    } else {
      // Runs that rotate strike: odd runsOffBat (normal/noball) or odd extraRuns (bye/legbye)
      const runningRuns =
        prev.extraType === 'bye' || prev.extraType === 'legbye'
          ? prev.extraRuns
          : prev.runsOffBat;
      if (runningRuns % 2 === 1) {
        [batter, nonStriker] = [nonStriker, batter];
      }
    }

    // End of over swaps strike (when previous ball completed an over)
    if (prev.isLegal && legalInCurrentOver === 0) {
      [batter, nonStriker] = [nonStriker, batter];
    }
  }

  // Rotate bowlers from the tail end (last 5 players in squad)
  const bowlingPool = teams.bowlingSquad.slice(-5);
  const bowler = bowlingPool[(overNum - 1) % bowlingPool.length];

  return {
    matchCompleted: false,
    innings,
    over: overNum,
    legalInCurrentOver,
    battingTeam: teams.battingTeam,
    bowlingTeam: teams.bowlingTeam,
    battingSquad: teams.battingSquad,
    bowlingSquad: teams.bowlingSquad,
    batter,
    nonStriker,
    bowler,
    state,
    inn1,
  };
}
