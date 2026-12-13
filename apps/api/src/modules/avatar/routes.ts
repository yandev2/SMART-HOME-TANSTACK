import { Hono } from 'hono';
import { avatarFetchSchema } from '@repo/contracts';
import { fetchSafeAvatarDataUrl } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

export const avatarRoutes = new Hono<AppEnv>();
avatarRoutes.use('*', requireAuth);

avatarRoutes.post(
  '/avatar-fetch',
  rateLimit({
    max: 15,
    windowMs: 60_000,
    prefix: 'rl-avatar-fetch',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = avatarFetchSchema.parse(body);
    const dataUrl = await fetchSafeAvatarDataUrl(input.url);
    return c.json({ dataUrl });
  },
);
