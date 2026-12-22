import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketForRuns, scorePrediction, validatePredictionWindow } from '../src/predictions.js';
import { computeScorecard } from '../src/cricketEngine.js';
import { DEFAULT_SQUAD_AUS, DEFAULT_SQUAD_IND } from '../src/db.js';

const match = {
  id: 'pred-test',
  title: 'IND vs AUS',
  teamA: 'India',
  teamB: 'Australia',
  teamAShort: 'IND',
  teamBShort: 'AUS',
  venue: 'MCG',
  format: 'T20',
  oversPerInnings: 20,
  status: 'live',
  currentCycle: 1,
  lastSeq: 0,
  squadA: DEFAULT_SQUAD_IND,
  squadB: DEFAULT_SQUAD_AUS,
  toss: { winner: 'IND', decision: 'bat' },
};

test('bucketForRuns maps totals correctly', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');
});

test('scorePrediction awards 10 exact, 3 adjacent, 0 opposite', () => {
  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('0-5', 8).points, 3);
  assert.equal(scorePrediction('0-5', 14).points, 0);

  assert.equal(scorePrediction('6-10', 7).points, 10);
  assert.equal(scorePrediction('6-10', 3).points, 3);
  assert.equal(scorePrediction('6-10', 12).points, 3);

  assert.equal(scorePrediction('11+', 15).points, 10);
  assert.equal(scorePrediction('11+', 9).points, 3);
  assert.equal(scorePrediction('11+', 2).points, 0);
});

test('validatePredictionWindow locks overs once the first ball is bowled', () => {
  const balls = [
    { seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 1, extraType: null, extraRuns: 0, totalRuns: 1, isWicket: false },
  ];
  const card = computeScorecard({ ...match, lastSeq: 1 }, balls, []);

  assert.equal(validatePredictionWindow(match, card, { innings: 1, over: 1, bucket: '6-10' }).ok, false);
  assert.equal(validatePredictionWindow(match, card, { innings: 1, over: 1, bucket: '6-10' }).status, 409);
  assert.equal(validatePredictionWindow(match, card, { innings: 1, over: 2, bucket: '6-10' }).ok, true);
  assert.equal(validatePredictionWindow(match, card, { innings: 1, over: 2, bucket: '99+' }).ok, false);
  assert.equal(validatePredictionWindow(match, card, { innings: 1, over: 21, bucket: '6-10' }).ok, false);
});
