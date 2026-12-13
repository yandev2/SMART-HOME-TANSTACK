import { Hono } from 'hono';
import { ttsRequestSchema } from '@repo/contracts';
import { synthesizeGeminiSpeech } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

export const ttsRoutes = new Hono<AppEnv>();
ttsRoutes.use('*', requireAuth);

ttsRoutes.post(
  '/',
  rateLimit({
    max: 25,
    windowMs: 60_000,
    prefix: 'rl-tts',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = ttsRequestSchema.parse(body);
    const { buffer, mimeType, tokenLabel } = await synthesizeGeminiSpeech(c.get('user').id, input);

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
        'X-TTS-Engine': 'gemini-tts',
        'X-TTS-Token-Label': encodeURIComponent(tokenLabel),
      },
    });
  },
);
