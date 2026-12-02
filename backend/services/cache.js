const crypto = require('crypto');
const { config } = require('../config/env');

/**
 * Small response cache. In-memory (TTL + LRU eviction) by default;
 * uses Redis automatically when REDIS_URL is set, so it also works across several server instances.
 */
class MemoryCache {
  constructor({ max = 500, ttlMs = 600000 } = {}) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.map = new Map();
  }
  async get(key) {
    const hit = this.map.get(key);
    if (!hit) return null;
    if (hit.expires < Date.now()) {
      this.map.delete(key);
      return null;
    }
    this.map.delete(key); // refresh LRU position
    this.map.set(key, hit);
    return hit.value;
  }
  async set(key, value, ttlMs = this.ttlMs) {
    this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  clear() {
    this.map.clear();
  }
}

class RedisCache {
  constructor(url, ttlSeconds) {
    const Redis = require('ioredis');
    this.client = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: false });
    this.client.on('error', (e) => console.error('Redis error:', e.message));
    this.ttlSeconds = ttlSeconds;
  }
  async get(key) {
    try {
      const raw = await this.client.get(`omnisolve:${key}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null; // cache must never break the request
    }
  }
  async set(key, value, ttlMs) {
    try {
      await this.client.set(`omnisolve:${key}`, JSON.stringify(value), 'EX', Math.round((ttlMs || this.ttlSeconds * 1000) / 1000));
    } catch {
      /* ignore */
    }
  }
}

const cacheKey = (parts) => crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');

let instance;
function getCache() {
  if (!instance) {
    instance = config.redisUrl
      ? new RedisCache(config.redisUrl, config.cacheTtlSeconds)
      : new MemoryCache({ ttlMs: config.cacheTtlSeconds * 1000 });
  }
  return instance;
}

module.exports = { MemoryCache, getCache, cacheKey };
