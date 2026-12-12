import { Hono } from 'hono';
import { chatRequestSchema } from '@repo/contracts';
import { clearChatHistory, getChatHistory, streamAssistantChat } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';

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

chatRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = chatRequestSchema.parse(body);
  const userId = c.get('user').id;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        await streamAssistantChat(userId, input, sendEvent);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi asisten AI.';
        sendEvent({ type: 'error', error: msg });
      } finally {
        controller.close();
      }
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
