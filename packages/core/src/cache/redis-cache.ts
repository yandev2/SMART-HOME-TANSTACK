import { Redis } from 'ioredis';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const MAX_MEMORY_ENTRIES = 10_000;

class CacheService {
  private redis: Redis | null = null;
  private memory = new Map<string, MemoryEntry>();
  private initialized = false;

  private pruneMemoryIfNeeded(now = Date.now()): void {
    if (this.memory.size < MAX_MEMORY_ENTRIES) return;
    for (const [k, entry] of this.memory.entries()) {
      if (now > entry.expiresAt) {
        this.memory.delete(k);
      }
    }
    while (this.memory.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey === undefined) break;
      this.memory.delete(oldestKey);
    }
  }

  private setMemoryEntry(key: string, entry: MemoryEntry): void {
    this.pruneMemoryIfNeeded();
    if (this.memory.has(key)) {
      this.memory.delete(key);
    }
    this.memory.set(key, entry);
  }

  private ensureInit(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (serverEnv.REDIS_URL) {
      const client = new Redis(serverEnv.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: false,
      });
      client.on('error', (err) => {
        logger.warn({ err: err.message }, 'Redis error, falling back gracefully on cache miss');
      });
      client.on('ready', () => {
        logger.info('Redis cache connected and active');
      });
      this.redis = client;
    } else {
      logger.info('REDIS_URL not set; using in-memory cache fallback');
    }
  }

  isRedisActive(): boolean {
    this.ensureInit();
    return this.redis !== null && this.redis.status === 'ready';
  }

  async getJson<T>(key: string): Promise<T | null> {
    this.ensureInit();
    if (this.redis && this.redis.status === 'ready') {
      try {
        const raw = await this.redis.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    }
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memory.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    this.ensureInit();
    const serialized = JSON.stringify(value);
    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.set(key, serialized, 'EX', Math.max(1, Math.floor(ttlSeconds)));
        return;
      } catch {
        // fallback to memory
      }
    }
    this.setMemoryEntry(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.ensureInit();
    this.memory.delete(key);
    if (this.redis && this.redis.status === 'ready') {
      try {
        await this.redis.del(key);
      } catch {
        // ignore
      }
    }
  }

  async incrWithTtl(key: string, windowSeconds: number): Promise<number> {
    this.ensureInit();
    if (this.redis && this.redis.status === 'ready') {
      try {
        const count = await this.redis.incr(key);
        if (count === 1) {
          await this.redis.expire(key, Math.max(1, Math.floor(windowSeconds)));
        }
        return count;
      } catch {
        // fallback
      }
    }
    const now = Date.now();
    const existing = this.memory.get(key);
    if (!existing || now > existing.expiresAt) {
      this.setMemoryEntry(key, { value: '1', expiresAt: now + windowSeconds * 1000 });
      return 1;
    }
    const next = Number(existing.value) + 1;
    existing.value = String(next);
    return next;
  }

  async acquireLock(key: string, ttlSeconds: number): Promise<boolean> {
    this.ensureInit();
    const ttl = Math.max(1, Math.floor(ttlSeconds));
    if (this.redis && this.redis.status === 'ready') {
      try {
        const res = await this.redis.set(key, '1', 'EX', ttl, 'NX');
        return res === 'OK';
      } catch {
        // fallback to in-memory lock if Redis transient failure occurs
      }
    }
    const now = Date.now();
    const existing = this.memory.get(key);
    if (existing && now <= existing.expiresAt) {
      return false;
    }
    this.setMemoryEntry(key, {
      value: '1',
      expiresAt: now + ttl * 1000,
    });
    return true;
  }

  async close(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
      this.redis = null;
    }
    this.memory.clear();
  }
}

export const cacheService = new CacheService();
