import type { Context, Next } from 'hono';
import { cacheService } from '@repo/core';
import { serverEnv } from '@repo/env/server';
import { extractTrustedClientIp } from './security.js';

export function rateLimit(options?: {
  max?: number;
  windowMs?: number;
  prefix?: string;
  keyGenerator?: (c: Context) => string | Promise<string>;
}) {
  const max = options?.max ?? serverEnv.RATE_LIMIT_MAX;
  const windowSec = Math.max(
    1,
    Math.ceil((options?.windowMs ?? serverEnv.RATE_LIMIT_WINDOW_MS) / 1000),
  );
  const prefix = options?.prefix ?? 'rl';

  return async (c: Context, next: Next) => {
    const customId = options?.keyGenerator
      ? await options.keyGenerator(c)
      : extractTrustedClientIp(c);
    const key = `${prefix}:${customId}`;
    const count = await cacheService.incrWithTtl(key, windowSec);
    if (count > max) {
      c.header('Retry-After', String(windowSec));
      return c.json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }, 429);
    }
    await next();
  };
}
