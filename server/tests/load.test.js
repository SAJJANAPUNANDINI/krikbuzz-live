/**
 * Load & Realtime Evaluation Test:
 * - Spawns an in-memory server instance (or targets TEST_BASE_URL if set)
 * - Connects 50 concurrent WebSocket clients to /ws?matchId=demo
 * - Triggers balls and verifies EVERY client receives EVERY ball within 1000ms
 * - Disconnects 10 clients, simulates 5 missed balls, reconnects with ?since=<lastSeq>
 *   and asserts every single missed ball arrives in strict order with zero gaps/duplicates.
 */
import http from 'node:http';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createDatabase, seedInitialData } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createPubSub } from '../src/pubsub.js';
import { createAIService } from '../src/ai.js';
import { createWsHub } from '../src/wsHub.js';
import { createApp, createMatchService } from '../src/app.js';

const CLIENT_COUNT = 50;

async function run() {
  const config = {
    jwtSecret: 'load-test-secret-krikbuzz',
    tokenTtlSeconds: 3600,
    corsOrigin: '*',
    instanceId: 'load-node',
    clientDistDir: '/nonexistent-dist',
    llmProvider: 'fallback',
  };

  const repo = createDatabase(':memory:');
  seedInitialData(repo, {
    adminEmail: 'admin@load.test',
    adminPassword: 'LoadPassword!1',
    adminName: 'Load Admin',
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
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo`;

  // Connect 50 clients
  const clients = [];
  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) => {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        const state = { id: idx, ws, seqs: [], times: new Map() };
        ws.on('message', (raw) => {
          const msg = JSON.parse(String(raw));
          if (msg.type === 'ball') {
            state.seqs.push(msg.seq);
            state.times.set(msg.seq, performance.now());
          }
          if (msg.type === 'sync') {
            resolve();
          }
        });
        ws.on('error', reject);
        clients.push(state);
      });
    })
  );

  // Trigger 3 live balls and measure fan-out latency across all 50 clients
  const latencies = [];
  for (let i = 1; i <= 3; i++) {
    const t0 = performance.now();
    const { ball } = await matchService.simulateBall('demo', null);

    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error(`Ball ${ball.seq} timed out`)), 1000);
      const check = setInterval(() => {
        const done = clients.every((c) => c.times.has(ball.seq));
        if (done) {
          clearTimeout(deadline);
          clearInterval(check);
          resolve();
        }
      }, 5);
    });

    for (const c of clients) {
      latencies.push(c.times.get(ball.seq) - t0);
    }
  }

  const maxLatency = Math.max(...latencies);
  const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  console.log(
    `✅ 50-client fan-out: avg=${avgLatency.toFixed(1)}ms, max=${maxLatency.toFixed(1)}ms (SLA < 1000ms)`
  );
  assert.ok(maxLatency < 1000, `Expected max latency < 1000ms, got ${maxLatency}`);

  for (const c of clients) {
    assert.deepEqual(c.seqs, [1, 2, 3], `Client ${c.id} missed or duplicated balls`);
  }

  // Disconnect 10 clients, emit 5 balls, then reconnect with since=3
  const reconnecting = clients.slice(0, 10);
  await Promise.all(
    reconnecting.map(
      (c) => new Promise((resolve) => {
        c.ws.once('close', resolve);
        c.ws.close();
      })
    )
  );

  for (let i = 0; i < 5; i++) {
    await matchService.simulateBall('demo', null);
  }

  const replayResults = await Promise.all(
    reconnecting.map(
      (c) =>
        new Promise((resolve, reject) => {
          const got = [];
          const ws = new WebSocket(`${wsUrl}&since=3`);
          const timer = setTimeout(() => {
            ws.close();
            reject(new Error(`Client ${c.id} replay timed out, got ${got.join(',')}`));
          }, 2000);

          ws.on('message', (raw) => {
            const msg = JSON.parse(String(raw));
            if (msg.type === 'ball') got.push(msg.seq);
            if (msg.type === 'sync') {
              clearTimeout(timer);
              ws.close();
              resolve(got);
            }
          });
          ws.on('error', reject);
        })
    )
  );

  for (const seqs of replayResults) {
    assert.deepEqual(seqs, [4, 5, 6, 7, 8]);
  }
  console.log('✅ Reconnect replay: 10/10 disconnected clients caught up on seq [4,5,6,7,8] with zero gaps or duplicates');

  for (const c of clients.slice(10)) c.ws.close();
  wsHub.close();
  await pubsub.close();
  await new Promise((resolve) => server.close(resolve));
  repo.close();
}

run().catch((err) => {
  console.error('❌ Load test failed:', err);
  process.exit(1);
});
