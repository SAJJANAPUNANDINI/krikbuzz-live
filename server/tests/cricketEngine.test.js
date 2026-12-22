import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcEconomy,
  calcRunRate,
  computeScorecard,
  formatOvers,
} from '../src/cricketEngine.js';
import { DEFAULT_SQUAD_AUS, DEFAULT_SQUAD_IND } from '../src/db.js';

const testMatch = {
  id: 'test',
  title: 'IND vs AUS',
  teamA: 'India',
  teamB: 'Australia',
  teamAShort: 'IND',
  teamBShort: 'AUS',
  venue: 'Wankhede',
  format: 'T20',
  oversPerInnings: 2,
  status: 'live',
  currentCycle: 1,
  lastSeq: 0,
  squadA: DEFAULT_SQUAD_IND,
  squadB: DEFAULT_SQUAD_AUS,
  toss: { winner: 'IND', decision: 'bat' },
};

test('formatOvers and calcRunRate handle legal balls accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(11), '1.5');
  assert.equal(calcRunRate(0, 0), 0);
  assert.equal(calcRunRate(12, 6), 12);
  assert.equal(calcRunRate(10, 8), 7.5);
  assert.equal(calcEconomy(6, 6), 6);
});

test('wides and noballs add runs but do NOT advance legal ball count or overs', () => {
  const balls = [
    { seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 4, extraType: null, extraRuns: 0, totalRuns: 4, isWicket: false },
    { seq: 2, cycle: 1, innings: 1, over: 1, ballInOver: 1, isLegal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 0, extraType: 'wide', extraRuns: 1, totalRuns: 1, isWicket: false },
    { seq: 3, cycle: 1, innings: 1, over: 1, ballInOver: 1, isLegal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 6, extraType: 'noball', extraRuns: 1, totalRuns: 7, isWicket: false },
    { seq: 4, cycle: 1, innings: 1, over: 1, ballInOver: 2, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 0, extraType: 'legbye', extraRuns: 1, totalRuns: 1, isWicket: false },
  ];

  const card = computeScorecard({ ...testMatch, lastSeq: 4 }, balls, []);
  assert.equal(card.runs, 13);
  assert.equal(card.wickets, 0);
  assert.equal(card.legalBalls, 2);
  assert.equal(card.overs, '0.2');
  assert.equal(card.runRate, 39);

  const inn1 = card.innings[0];
  assert.equal(inn1.extras.total, 3);
  assert.equal(inn1.extras.wides, 1);
  assert.equal(inn1.extras.noballs, 1);
  assert.equal(inn1.extras.legbyes, 1);

  // Rohit faced 3 balls (wide excluded, noball/legbye included) and hit 4+6=10
  const rohit = inn1.batters.find((b) => b.name === 'Rohit Sharma');
  assert.equal(rohit.runs, 10);
  assert.equal(rohit.balls, 3);

  // Legbye is NOT charged to bowler
  const starc = inn1.bowlers.find((b) => b.name === 'Mitchell Starc');
  assert.equal(starc.runsConceded, 12);
  assert.equal(starc.legalBalls, 2);
});

test('run out increments team wickets without crediting the bowler', () => {
  const balls = [
    { seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Pat Cummins', runsOffBat: 0, extraType: null, extraRuns: 0, totalRuns: 0, isWicket: true, wicketType: 'run out', dismissedBatter: 'Rohit Sharma', fielder: 'Glenn Maxwell' },
    { seq: 2, cycle: 1, innings: 1, over: 1, ballInOver: 2, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Virat Kohli', nonStriker: 'Yashasvi Jaiswal', bowler: 'Pat Cummins', runsOffBat: 0, extraType: null, extraRuns: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Virat Kohli', fielder: null },
  ];

  const card = computeScorecard({ ...testMatch, lastSeq: 2 }, balls, []);
  assert.equal(card.wickets, 2);
  assert.equal(card.innings[0].fallOfWickets.length, 2);
  assert.equal(card.innings[0].bowlers[0].wickets, 1);
});
