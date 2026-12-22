import test from 'node:test';
import assert from 'node:assert/strict';
import { createAIService, verifyGroundedNumbers } from '../src/ai.js';
import { computeScorecard } from '../src/cricketEngine.js';
import { DEFAULT_SQUAD_AUS, DEFAULT_SQUAD_IND } from '../src/db.js';

const ai = createAIService({ llmProvider: 'fallback' });

const match = {
  id: 'ai-test',
  title: 'IND vs AUS',
  teamA: 'India',
  teamB: 'Australia',
  teamAShort: 'IND',
  teamBShort: 'AUS',
  venue: 'Wankhede Stadium',
  format: 'T20',
  oversPerInnings: 20,
  status: 'live',
  currentCycle: 1,
  lastSeq: 3,
  squadA: DEFAULT_SQUAD_IND,
  squadB: DEFAULT_SQUAD_AUS,
  toss: { winner: 'IND', decision: 'bat' },
};

const balls = [
  { seq: 1, cycle: 1, innings: 1, over: 1, ballInOver: 1, label: '0.1', isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 6, extraType: null, extraRuns: 0, totalRuns: 6, isWicket: false },
  { seq: 2, cycle: 1, innings: 1, over: 1, ballInOver: 2, label: '0.2', isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 4, extraType: null, extraRuns: 0, totalRuns: 4, isWicket: false },
  { seq: 3, cycle: 1, innings: 1, over: 1, ballInOver: 3, label: '0.3', isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batter: 'Rohit Sharma', nonStriker: 'Yashasvi Jaiswal', bowler: 'Mitchell Starc', runsOffBat: 0, extraType: null, extraRuns: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit Sharma' },
];

test('verifyGroundedNumbers rejects hallucinated figures', () => {
  const facts = { runs: 10, wickets: 1, batter: 'Rohit Sharma', batterRuns: 10 };
  assert.equal(verifyGroundedNumbers('Rohit scored 10 runs.', facts).valid, true);
  assert.equal(verifyGroundedNumbers('Rohit scored 85 runs.', facts).valid, false);
  assert.deepEqual(verifyGroundedNumbers('Rohit hit 142 meters.', facts).unverifiedNumbers, ['142']);
});

test('Ask the match answers accurately from stored data and refuses out-of-scope questions', async () => {
  const card = computeScorecard(match, balls, []);

  const topRes = await ai.askTheMatch('Who is the top scorer?', match, card, balls);
  assert.equal(topRes.grounded, true);
  assert.equal(topRes.refused, false);
  assert.match(topRes.answer, /Rohit Sharma/);
  assert.match(topRes.answer, /10 runs/);

  const weatherRes = await ai.askTheMatch('What is the weather forecast tomorrow?', match, card, balls);
  assert.equal(weatherRes.refused, true);
  assert.match(weatherRes.answer, /cannot answer/i);

  const predictRes = await ai.askTheMatch('Who will win this match?', match, card, balls);
  assert.equal(predictRes.refused, true);
});

test('AI moderation blocks abuse and allows normal cricket banter', async () => {
  const clean = await ai.moderateChat('What a massive six by Rohit! IND looking strong.');
  assert.equal(clean.allowed, true);

  const abusive = await ai.moderateChat('You are a fucking idiot go die');
  assert.equal(abusive.allowed, false);
});

test('Ball commentary produces grounded single-line text without inventing stats', async () => {
  const six = await ai.generateBallCommentary(balls[0]);
  assert.match(six.text, /SIX/i);
  assert.match(six.text, /Rohit Sharma/);

  const wkt = await ai.generateBallCommentary(balls[2]);
  assert.match(wkt.text, /WICKET/i);
  assert.match(wkt.text, /Mitchell Starc/);
});
