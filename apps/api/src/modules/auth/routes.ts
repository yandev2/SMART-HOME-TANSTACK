import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { loginSchema, updateProfileSchema } from '@repo/contracts';
import { loginUser, logoutSessionToken, updateMyProfile } from '@repo/core';
import { serverEnv } from '@repo/env/server';
import { requireAuth, SESSION_COOKIE_NAME, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';

export const authRoutes = new Hono<AppEnv>();

authRoutes.post(
  '/login',
  rateLimit({ max: 30, windowMs: 60_000, prefix: 'rl-auth' }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = loginSchema.parse(body);
    const { user, rawToken, expiresAt } = await loginUser(input, {
      userAgent: c.req.header('user-agent') ?? null,
      ipAddress: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    });

    setCookie(c, SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: serverEnv.COOKIE_SECURE,
      path: '/',
      expires: expiresAt,
    });

    return c.json({ user });
  },
);

authRoutes.post('/logout', requireAuth, async (c) => {
  await logoutSessionToken(c.get('rawToken'));
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (c) => {
  return c.json({
    user: c.get('user'),
  });
});

authRoutes.patch('/profile', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateProfileSchema.parse(body);
  const user = await updateMyProfile(c.get('user').id, input);
  return c.json({ ok: true, user });
});
