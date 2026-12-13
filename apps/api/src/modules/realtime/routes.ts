import { Hono } from 'hono';
import { realtimeBus } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

const MAX_SSE_PER_USER = 6;
const MAX_SSE_GLOBAL = 500;
const activeConnectionsByUser = new Map<string, number>();
let activeGlobalConnections = 0;

function acquireSseSlot(userId: string): boolean {
  if (activeGlobalConnections >= MAX_SSE_GLOBAL) return false;
  const current = activeConnectionsByUser.get(userId) ?? 0;
  if (current >= MAX_SSE_PER_USER) return false;
  activeConnectionsByUser.set(userId, current + 1);
  activeGlobalConnections += 1;
  return true;
}

function releaseSseSlot(userId: string): void {
  const current = activeConnectionsByUser.get(userId) ?? 0;
  if (current <= 1) activeConnectionsByUser.delete(userId);
  else activeConnectionsByUser.set(userId, current - 1);
  activeGlobalConnections = Math.max(0, activeGlobalConnections - 1);
}

export const realtimeRoutes = new Hono<AppEnv>();
realtimeRoutes.use('*', requireAuth);

realtimeRoutes.get(
  '/events',
  rateLimit({
    max: 30,
    windowMs: 60_000,
    prefix: 'rl-realtime',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  (c) => {
    const userId = c.get('user').id;
    if (!acquireSseSlot(userId)) {
      return c.json(
        { ok: false, error: 'Terlalu banyak koneksi realtime aktif pada akun Anda.' },
        429,
      );
    }

    const encoder = new TextEncoder();
    let cleanedUp = false;
    let cleanup = () => {};

    const runCleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      cleanup();
      releaseSseSlot(userId);
    };

    const stream = new ReadableStream({
      start(controller) {
        const send = (event: string, data: unknown) => {
          if (cleanedUp) return;
          try {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          } catch {
            runCleanup();
          }
        };

        send('connected', { ok: true, timestamp: Date.now() });

        const unsubscribe = realtimeBus.subscribe(userId, (evt) => {
          send('change', { entity: evt.entity, timestamp: evt.timestamp });
        });

        const heartbeat = setInterval(() => {
          if (cleanedUp) return;
          try {
            controller.enqueue(encoder.encode(': heartbeat\n\n'));
          } catch {
            runCleanup();
          }
        }, 25_000);

        const onAbort = () => {
          runCleanup();
          try {
            controller.close();
          } catch {
            // ignore
          }
        };

        c.req.raw.signal.addEventListener('abort', onAbort, { once: true });

        cleanup = () => {
          clearInterval(heartbeat);
          unsubscribe();
          c.req.raw.signal.removeEventListener('abort', onAbort);
        };
      },
      cancel() {
        runCleanup();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  },
);
