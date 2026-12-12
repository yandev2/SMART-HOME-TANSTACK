import { Hono } from 'hono';
import { avatarFetchSchema } from '@repo/contracts';
import { fetchSafeAvatarDataUrl } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';

export const avatarRoutes = new Hono<AppEnv>();
avatarRoutes.use('*', requireAuth);

avatarRoutes.post('/avatar-fetch', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = avatarFetchSchema.parse(body);
  const dataUrl = await fetchSafeAvatarDataUrl(input.url);
  return c.json({ dataUrl });
});
