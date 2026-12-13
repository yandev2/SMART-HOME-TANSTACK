import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { loginSchema, updateProfileSchema } from '@repo/contracts';
import { cacheService, loginUser, logoutSessionToken, updateMyProfile } from '@repo/core';
import { serverEnv } from '@repo/env/server';
import { requireAuth, SESSION_COOKIE_NAME, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

export const authRoutes = new Hono<AppEnv>();

authRoutes.post(
  '/login',
  rateLimit({ max: 20, windowMs: 60_000, prefix: 'rl-auth-ip' }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = loginSchema.parse(body);
    const normalizedEmail = input.email.trim().toLowerCase();
    const emailRateKey = `rl-auth-email:${normalizedEmail}`;
    const attempts = await cacheService.incrWithTtl(emailRateKey, 300);
    if (attempts > 15) {
      return c.json(
        {
          ok: false,
          error: 'Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.',
        },
        429,
      );
    }

    const { user, rawToken, expiresAt } = await loginUser(input, {
      userAgent: c.req.header('user-agent')?.slice(0, 300) ?? null,
      ipAddress: extractTrustedClientIp(c),
    });

    await cacheService.del(emailRateKey);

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

authRoutes.patch(
  '/profile',
  requireAuth,
  rateLimit({
    max: 15,
    windowMs: 60_000,
    prefix: 'rl-profile',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = updateProfileSchema.parse(body);
    const user = await updateMyProfile(c.get('user').id, input, c.get('sessionId'));
    return c.json({ ok: true, user });
  },
);
