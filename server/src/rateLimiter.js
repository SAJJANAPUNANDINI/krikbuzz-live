/**
 * Sliding-window rate limiter.
 * Uses Redis sorted sets when a Redis client is provided (multi-instance G1),
 * otherwise falls back to an in-memory Map with automatic pruning.
 */
export class SlidingWindowRateLimiter {
  constructor({ maxRequests = 5, windowMs = 10_000, redisClient = null, prefix = 'krikbuzz:rl:' } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.redisClient = redisClient;
    this.prefix = prefix;
    this.buckets = new Map();
  }

  async consume(key) {
    const now = Date.now();
    if (this.redisClient && this.redisClient.status === 'ready') {
      return this._consumeRedis(key, now);
    }
    return this._consumeMemory(key, now);
  }

  _consumeMemory(key, now) {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key) || [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const retryAfterMs = Math.max(200, oldest + this.windowMs - now);
      this.buckets.set(key, active);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    active.push(now);
    this.buckets.set(key, active);

    // Opportunistic cleanup to keep memory bounded
    if (this.buckets.size > 5000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return { allowed: true, remaining: this.maxRequests - active.length, retryAfterMs: 0 };
  }

  async _consumeRedis(key, now) {
    const redisKey = `${this.prefix}${key}`;
    const cutoff = now - this.windowMs;
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

    const results = await this.redisClient
      .multi()
      .zremrangebyscore(redisKey, 0, cutoff)
      .zcard(redisKey)
      .exec();

    const currentCount = Number(results?.[1]?.[1] ?? 0);
    if (currentCount >= this.maxRequests) {
      const oldestRows = await this.redisClient.zrange(redisKey, 0, 0, 'WITHSCORES');
      const oldest = oldestRows.length >= 2 ? Number(oldestRows[1]) : now;
      const retryAfterMs = Math.max(200, oldest + this.windowMs - now);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    await this.redisClient
      .multi()
      .zadd(redisKey, now, member)
      .pexpire(redisKey, this.windowMs + 1000)
      .exec();

    return { allowed: true, remaining: this.maxRequests - (currentCount + 1), retryAfterMs: 0 };
  }
}
