import http from 'node:http';
import { config } from './config.js';
import { createDatabase, seedInitialData } from './db.js';
import { hashPassword } from './auth.js';
import { createPubSub } from './pubsub.js';
import { createAIService } from './ai.js';
import { createWsHub } from './wsHub.js';
import { createApp, createMatchService } from './app.js';
import { createSimulator } from './simulator.js';

async function bootstrap() {
  const repo = createDatabase(config.sqlitePath);
  seedInitialData(repo, {
    adminEmail: config.adminEmail,
    adminPassword: config.adminPassword,
    adminName: config.adminName,
    hashPassword,
    oversPerInnings: config.simulatorOversPerInnings,
  });

  const pubsub = await createPubSub({
    redisUrl: config.redisUrl,
    instanceId: config.instanceId,
  });
  const ai = createAIService(config);
  const matchService = createMatchService({ repo, pubsub, ai });

  const server = http.createServer();
  const wsHub = createWsHub({ server, repo, pubsub });
  const app = createApp({ config, repo, pubsub, ai, matchService, wsHub });
  server.on('request', app);

  // Warm the demo match with 1 complete over if brand new so first-time fans see live stats immediately
  const demoMatch = repo.getMatch('demo');
  if (demoMatch && demoMatch.lastSeq === 0 && config.simulatorEnabled) {
    for (let i = 0; i < 6; i++) {
      await matchService.simulateBall('demo', null);
    }
  }

  const simulator = createSimulator({
    repo,
    matchService,
    intervalMs: config.simulatorIntervalMs,
    pauseMs: config.simulatorPauseMs,
  });

  if (config.simulatorEnabled) {
    simulator.start();
  }

  server.listen(config.port, config.host, () => {
    console.log(
      [
        `🏏 Krikbuzz Live server listening on http://localhost:${config.port}`,
        `   WebSocket hub: ws://localhost:${config.port}/ws?matchId=demo&since=0`,
        `   Pub/Sub mode:  ${pubsub.mode}`,
        `   AI provider:   ${ai.providerName()}`,
        `   Simulator:     ${config.simulatorEnabled ? `running (${config.simulatorIntervalMs}ms/ball)` : 'disabled'}`,
      ].join('\n')
    );
  });

  async function shutdown() {
    console.log('\n[server] shutting down gracefully...');
    simulator.stop();
    wsHub.close();
    await pubsub.close();
    server.close(() => {
      repo.close();
      process.exit(0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
