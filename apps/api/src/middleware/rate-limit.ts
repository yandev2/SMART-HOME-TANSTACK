import type { Context, Next } from 'hono';
import { cacheService } from '@repo/core';
import { serverEnv } from '@repo/env/server';

export function rateLimit(options?: { max?: number; windowMs?: number; prefix?: string }) {
  const max = options?.max ?? serverEnv.RATE_LIMIT_MAX;
  const windowSec = Math.max(
    1,
    Math.ceil((options?.windowMs ?? serverEnv.RATE_LIMIT_WINDOW_MS) / 1000),
  );
  const prefix = options?.prefix ?? 'rl';

  return async (c: Context, next: Next) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip') ||
      'unknown';
    const key = `${prefix}:${ip}`;
    const count = await cacheService.incrWithTtl(key, windowSec);
    if (count > max) {
      return c.json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar.' }, 429);
    }
    await next();
  };
}
