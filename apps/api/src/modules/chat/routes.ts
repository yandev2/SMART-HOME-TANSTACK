import { Hono } from 'hono';
import { chatRequestSchema } from '@repo/contracts';
import { clearChatHistory, getChatHistory, streamAssistantChat } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

export const chatRoutes = new Hono<AppEnv>();
chatRoutes.use('*', requireAuth);

chatRoutes.get('/', async (c) => {
  const messages = await getChatHistory(c.get('user').id);
  return c.json({ messages });
});

chatRoutes.delete('/', async (c) => {
  await clearChatHistory(c.get('user').id);
  return c.json({ ok: true });
});

chatRoutes.post(
  '/',
  rateLimit({
    max: 25,
    windowMs: 60_000,
    prefix: 'rl-chat',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = chatRequestSchema.parse(body);
    const userId = c.get('user').id;
    const reqSignal = c.req.raw.signal;

    const encoder = new TextEncoder();
    const abortController = new AbortController();
    const abortSignal = AbortSignal.any([reqSignal, abortController.signal]);

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const safeClose = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // ignore already closed stream
          }
        };

        const sendEvent = (payload: Record<string, unknown>) => {
          if (closed || abortSignal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          } catch {
            closed = true;
            abortController.abort();
          }
        };

        try {
          await streamAssistantChat(userId, { ...input, abortSignal }, sendEvent);
        } catch (err) {
          if (!abortSignal.aborted) {
            const msg =
              err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi asisten AI.';
            sendEvent({ type: 'error', error: msg });
          }
        } finally {
          safeClose();
        }
      },
      cancel() {
        abortController.abort();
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
