import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { ZodError } from 'zod';
import { AppError, cacheService } from '@repo/core';
import { getDb, sql } from '@repo/db';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';
import { requireActiveSubscription, requireAuth } from './middleware/auth.js';
import { rateLimit } from './middleware/rate-limit.js';
import { enforceMutationOrigin } from './middleware/security.js';
import { adminRoutes } from './modules/admin/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { avatarRoutes } from './modules/avatar/routes.js';
import { billingRoutes } from './modules/billing/routes.js';
import { chatRoutes } from './modules/chat/routes.js';
import { controllersRoutes } from './modules/controllers/routes.js';
import { devicesRoutes } from './modules/devices/routes.js';
import { iotRoutes } from './modules/iot/routes.js';
import { presetsRoutes } from './modules/presets/routes.js';
import { realtimeRoutes } from './modules/realtime/routes.js';
import { roomsRoutes } from './modules/rooms/routes.js';
import { schedulesRoutes } from './modules/schedules/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { ttsRoutes } from './modules/tts/routes.js';
import { wledRoutes } from './modules/wled/routes.js';

export function createApp() {
  const app = new Hono();

  app.use('*', secureHeaders());

  const allowedOrigins = serverEnv.CORS_ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        return allowedOrigins.includes(origin) ? origin : '';
      },
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'x-device-token'],
      exposeHeaders: ['X-TTS-Engine', 'X-TTS-Mime-Type', 'X-TTS-Sample-Rate', 'X-TTS-Token-Label'],
    }),
  );

  // Batas ukuran payload HTTP per kategori endpoint (anti-Memory/DoS)
  const payloadTooLargeHandler = (c: { json: (body: unknown, status: 413) => Response }) =>
    c.json(
      {
        ok: false,
        error: 'Ukuran payload melebihi batas yang diizinkan.',
        code: 'PAYLOAD_TOO_LARGE',
      },
      413,
    );

  app.use('/api/iot/*', bodyLimit({ maxSize: 16 * 1024, onError: payloadTooLargeHandler }));
  app.use(
    '/api/billing/renew',
    bodyLimit({ maxSize: 2 * 1024 * 1024, onError: payloadTooLargeHandler }),
  );
  app.use(
    '/api/settings/assistant',
    bodyLimit({ maxSize: 4 * 1024 * 1024, onError: payloadTooLargeHandler }),
  );
  app.use('/api/*', async (c, next) => {
    if (
      c.req.path.startsWith('/api/iot/') ||
      c.req.path === '/api/billing/renew' ||
      c.req.path === '/api/settings/assistant'
    ) {
      await next();
      return;
    }
    return bodyLimit({ maxSize: 256 * 1024, onError: payloadTooLargeHandler })(c, next);
  });

  // Lapis kedua proteksi CSRF untuk mutasi API cookie-authenticated
  app.use('/api/*', enforceMutationOrigin(allowedOrigins));

  // Global rate limit fallback untuk API non-IoT
  const globalApiLimiter = rateLimit({
    max: serverEnv.RATE_LIMIT_MAX,
    windowMs: serverEnv.RATE_LIMIT_WINDOW_MS,
    prefix: 'rl-api-global',
  });
  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/iot/')) {
      await next();
      return;
    }
    return globalApiLimiter(c, next);
  });

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      const msg = err.issues.map((i) => i.message).join('; ');
      return c.json({ ok: false, error: msg, code: 'VALIDATION_ERROR' }, 400);
    }
    if (err instanceof AppError) {
      return c.json({ ok: false, error: err.message, code: err.code }, err.statusCode as 400);
    }
    logger.error({ err }, 'Unhandled API error');
    return c.json({ ok: false, error: 'Terjadi kesalahan internal server.' }, 500);
  });

  app.get('/health/live', (c) => {
    return c.json({ ok: true, service: 'smart-home-api', redis: cacheService.isRedisActive() });
  });

  app.get(
    '/health/ready',
    rateLimit({ max: 60, windowMs: 60_000, prefix: 'rl-health-ready' }),
    async (c) => {
      await getDb().execute(sql`SELECT 1`);
      return c.json({ ok: true, db: 'connected', redis: cacheService.isRedisActive() });
    },
  );

  app.route('/api/auth', authRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/api/billing', billingRoutes);

  // Guard langganan aktif untuk seluruh endpoint operasional Smart Home, AI & Realtime
  for (const protectedPath of [
    '/api/rooms/*',
    '/api/rooms',
    '/api/controllers/*',
    '/api/controllers',
    '/api/devices/*',
    '/api/devices',
    '/api/presets/*',
    '/api/presets',
    '/api/wled/*',
    '/api/wled',
    '/api/schedules/*',
    '/api/schedules',
    '/api/chat/*',
    '/api/chat',
    '/api/tts/*',
    '/api/tts',
    '/api/settings/*',
    '/api/settings',
    '/api/realtime/*',
    '/api/realtime',
    '/api/avatar-fetch',
  ]) {
    app.use(protectedPath, requireAuth, requireActiveSubscription);
  }

  app.route('/api/rooms', roomsRoutes);
  app.route('/api/controllers', controllersRoutes);
  app.route('/api/devices', devicesRoutes);
  app.route('/api/presets', presetsRoutes);
  app.route('/api/wled', wledRoutes);
  app.route('/api/schedules', schedulesRoutes);
  app.route('/api/iot', iotRoutes);
  app.route('/api/chat', chatRoutes);
  app.route('/api/tts', ttsRoutes);
  app.route('/api/settings', settingsRoutes);
  app.route('/api/realtime', realtimeRoutes);
  app.route('/api', avatarRoutes);

  return app;
}
