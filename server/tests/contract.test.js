import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { createDatabase, seedInitialData } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createPubSub } from '../src/pubsub.js';
import { createAIService } from '../src/ai.js';
import { createWsHub } from '../src/wsHub.js';
import { createApp, createMatchService } from '../src/app.js';

async function startTestServer() {
  const config = {
    jwtSecret: 'test-secret-krikbuzz-123456',
    tokenTtlSeconds: 3600,
    corsOrigin: '*',
    instanceId: 'test-node',
    clientDistDir: '/nonexistent-dist',
    llmProvider: 'fallback',
  };
  const repo = createDatabase(':memory:');
  seedInitialData(repo, {
    adminEmail: 'admin@test.local',
    adminPassword: 'AdminPassword!1',
    adminName: 'Test Admin',
    hashPassword,
    oversPerInnings: 20,
  });
  const pubsub = await createPubSub({ redisUrl: '' });
  const ai = createAIService(config);
  const matchService = createMatchService({ repo, pubsub, ai });
  const server = http.createServer();
  const wsHub = createWsHub({ server, repo, pubsub });
  const app = createApp({ config, repo, pubsub, ai, matchService, wsHub });
  server.on('request', app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;

  return {
    baseUrl,
    wsBase,
    close: async () => {
      wsHub.close();
      await pubsub.close();
      await new Promise((resolve) => server.close(resolve));
      repo.close();
    },
  };
}

async function reqJson(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('full required API contract + WS replay + predictions + moderation + rate limit', async (t) => {
  const srv = await startTestServer();
  t.after(async () => srv.close());

  // 1. Health
  const health = await reqJson(srv.baseUrl, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');

  // 2. Auth signup (role always forced to fan even if client tries role: admin!)
  const signup = await reqJson(srv.baseUrl, '/api/auth/signup', {
    method: 'POST',
    body: { email: 'fan@test.local', password: 'password123', name: 'Fan One', role: 'admin' },
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.json.token);
  assert.equal(signup.json.user.role, 'fan');
  const fanToken = signup.json.token;

  // Login fan
  const fanLogin = await reqJson(srv.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email: 'fan@test.local', password: 'password123' },
  });
  assert.equal(fanLogin.status, 200);
  assert.ok(fanLogin.json.token);

  // Login admin
  const adminLogin = await reqJson(srv.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@test.local', password: 'AdminPassword!1' },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.json.user.role, 'admin');
  const adminToken = adminLogin.json.token;

  // 3. Simulate is admin-only
  assert.equal((await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST' })).status, 401);
  assert.equal(
    (await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: fanToken })).status,
    403
  );

  // 4. Prediction for over 1 before any ball is bowled -> OK, duplicate -> 409
  const pred1 = await reqJson(srv.baseUrl, '/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 1, bucket: '6-10' },
  });
  assert.equal(pred1.status, 201);

  const dupPred = await reqJson(srv.baseUrl, '/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 1, bucket: '0-5' },
  });
  assert.equal(dupPred.status, 409);

  // 5. Simulate exact 6 legal balls scoring 8 runs (bucket 6-10 -> exact hit = 10 pts!)
  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 4 } } });
  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 1 } } });
  // After first ball, predicting over 1 must now be locked (409)
  const lockedPred = await reqJson(srv.baseUrl, '/api/matches/demo/predictions', {
    method: 'POST',
    token: adminToken,
    body: { innings: 1, over: 1, bucket: '6-10' },
  });
  assert.equal(lockedPred.status, 409);

  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 2 } } });
  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 1 } } });
  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 0 } } });
  await reqJson(srv.baseUrl, '/api/matches/demo/simulate', { method: 'POST', token: adminToken, body: { override: { runsOffBat: 0 } } });

  // 6. Leaderboard reflects exact hit (+10 pts)
  const board = await reqJson(srv.baseUrl, '/api/matches/demo/leaderboard');
  assert.equal(board.status, 200);
  assert.equal(board.json.leaderboard[0].name, 'Fan One');
  assert.equal(board.json.leaderboard[0].points, 10);

  // 7. REST balls replay (?since=2 returns seq 3..6)
  const ballsSince = await reqJson(srv.baseUrl, '/api/matches/demo/balls?since=2');
  assert.equal(ballsSince.status, 200);
  assert.deepEqual(ballsSince.json.balls.map((b) => b.seq), [3, 4, 5, 6]);

  // 8. WebSocket replay (?matchId=demo&since=2 receives 3,4,5,6 in order BEFORE live seq 7)
  const receivedSeqs = [];
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${srv.wsBase}/ws?matchId=demo&since=2`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Timed out waiting for WS balls. Got: ${receivedSeqs.join(',')}`));
    }, 3000);

    ws.on('message', async (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'ball') {
        receivedSeqs.push(msg.seq);
        if (msg.seq === 7) {
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      }
      if (msg.type === 'sync') {
        // Trigger a live ball after replay sync
        await reqJson(srv.baseUrl, '/api/matches/demo/simulate', {
          method: 'POST',
          token: adminToken,
          body: { override: { runsOffBat: 6 } },
        });
      }
    });
    ws.on('error', reject);
  });
  assert.deepEqual(receivedSeqs, [3, 4, 5, 6, 7]);

  // 9. Ask the match (grounded + refusal)
  const askScore = await reqJson(srv.baseUrl, '/api/matches/demo/ask', {
    method: 'POST',
    body: { question: 'Who is the top scorer?' },
  });
  assert.equal(askScore.status, 200);
  assert.ok(askScore.json.answer.length > 0);
  assert.equal(askScore.json.grounded, true);

  const askRefuse = await reqJson(srv.baseUrl, '/api/matches/demo/ask', {
    method: 'POST',
    body: { question: 'What is the weather forecast tomorrow?' },
  });
  assert.equal(askRefuse.status, 200);
  assert.equal(askRefuse.json.refused, true);

  // 10. Fan chat moderation (422) and rate limit (5 per 10s -> 6th is 429)
  const badChat = await reqJson(srv.baseUrl, '/api/matches/demo/chat', {
    method: 'POST',
    token: fanToken,
    body: { text: 'You stupid fucking loser' },
  });
  assert.equal(badChat.status, 422);

  // Note: 422 consumed 1 slot in the rate limiter (or check 5 valid messages then 429)
  const statuses = [];
  for (let i = 0; i < 6; i++) {
    const r = await reqJson(srv.baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      token: fanToken,
      body: { text: `Go India go! Cheer #${i}` },
    });
    statuses.push(r.status);
  }
  assert.ok(statuses.includes(201));
  assert.equal(statuses[statuses.length - 1], 429);

  // 11. Matches endpoint includes demo
  const matches = await reqJson(srv.baseUrl, '/api/matches');
  assert.equal(matches.status, 200);
  assert.ok(matches.json.matches.some((m) => m.id === 'demo'));
});
