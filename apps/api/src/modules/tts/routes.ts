import { Hono } from 'hono';
import { ttsRequestSchema } from '@repo/contracts';
import { streamGeminiSpeech, synthesizeGeminiSpeech } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp } from '../../middleware/security.js';

export const ttsRoutes = new Hono<AppEnv>();
ttsRoutes.use('*', requireAuth);

const ttsRateLimit = rateLimit({
  max: 25,
  windowMs: 60_000,
  prefix: 'rl-tts',
  keyGenerator: (c) =>
    (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
});

ttsRoutes.post('/', ttsRateLimit, async (c) => {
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
});

ttsRoutes.post('/stream', ttsRateLimit, async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = ttsRequestSchema.parse(body);
  const { stream, mimeType, sampleRate, tokenLabel } = await streamGeminiSpeech(
    c.get('user').id,
    input,
    c.req.raw.signal,
  );

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'X-TTS-Engine': 'gemini-tts-stream',
      'X-TTS-Mime-Type': encodeURIComponent(mimeType),
      'X-TTS-Sample-Rate': String(sampleRate),
      'X-TTS-Token-Label': encodeURIComponent(tokenLabel),
    },
  });
});
