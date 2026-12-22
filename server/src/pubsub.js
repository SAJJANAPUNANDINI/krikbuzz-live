import { EventEmitter } from 'node:events';

/**
 * Pub/Sub abstraction supporting both single-node in-memory fan-out
 * and multi-instance Redis Pub/Sub scaling (G1) when REDIS_URL is set.
 */
export async function createPubSub({ redisUrl = '', instanceId = 'node-local' } = {}) {
  const localBus = new EventEmitter();
  localBus.setMaxListeners(0);

  let redisPub = null;
  let redisSub = null;
  let redisRateLimit = null;
  let mode = 'memory';

  if (redisUrl) {
    try {
      const { default: Redis } = await import('ioredis');
      const commonOpts = {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        retryStrategy: (times) => (times > 5 ? null : Math.min(times * 250, 2000)),
        lazyConnect: true,
      };
      redisPub = new Redis(redisUrl, commonOpts);
      redisSub = new Redis(redisUrl, commonOpts);
      redisRateLimit = new Redis(redisUrl, commonOpts);

      await Promise.all([redisPub.connect(), redisSub.connect(), redisRateLimit.connect()]);
      await redisSub.psubscribe('krikbuzz:match:*');

      redisSub.on('pmessage', (_pattern, channel, rawMessage) => {
        try {
          const parsed = JSON.parse(rawMessage);
          const matchId = channel.replace('krikbuzz:match:', '');
          localBus.emit(matchId, parsed.payload);
        } catch (err) {
          console.error('[pubsub] failed to parse redis message:', err.message);
        }
      });

      mode = 'redis';
      console.log(`[pubsub] Redis pub/sub connected (${redisUrl}) as ${instanceId}`);
    } catch (err) {
      console.warn(`[pubsub] Redis unavailable (${err.message}); falling back to in-memory bus.`);
      redisPub?.disconnect();
      redisSub?.disconnect();
      redisRateLimit?.disconnect();
      redisPub = null;
      redisSub = null;
      redisRateLimit = null;
      mode = 'memory';
    }
  }

  return {
    mode,
    redisClient: redisRateLimit,

    subscribe(matchId, handler) {
      localBus.on(matchId, handler);
      return () => localBus.off(matchId, handler);
    },

    publish(matchId, payload) {
      if (mode === 'redis' && redisPub?.status === 'ready') {
        const envelope = JSON.stringify({ origin: instanceId, ts: Date.now(), payload });
        redisPub.publish(`krikbuzz:match:${matchId}`, envelope).catch((err) => {
          console.error('[pubsub] redis publish error, delivering locally:', err.message);
          localBus.emit(matchId, payload);
        });
        return;
      }
      localBus.emit(matchId, payload);
    },

    async close() {
      localBus.removeAllListeners();
      if (redisSub) await redisSub.quit().catch(() => {});
      if (redisPub) await redisPub.quit().catch(() => {});
      if (redisRateLimit) await redisRateLimit.quit().catch(() => {});
    },
  };
}
