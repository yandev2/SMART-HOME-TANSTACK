import { Hono } from 'hono';
import { realtimeBus } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';

export const realtimeRoutes = new Hono<AppEnv>();
realtimeRoutes.use('*', requireAuth);

realtimeRoutes.get('/events', (c) => {
  const userId = c.get('user').id;
  const encoder = new TextEncoder();

  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send('connected', { ok: true, timestamp: Date.now() });

      const unsubscribe = realtimeBus.subscribe(userId, (evt) => {
        send('change', { entity: evt.entity, timestamp: evt.timestamp });
      });

      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(': heartbeat\n\n'));
      }, 25_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
});
