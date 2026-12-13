import { GoogleGenAI } from '@google/genai';
import { ALLOWED_GEMINI_VOICE_SET, type AssistantGender } from '@repo/contracts';
import { logger } from '@repo/logger';
import { ValidationError } from '../common/errors.js';
import {
  classifyGeminiFailoverError,
  clearGeminiCooldown,
  recordGeminiRequest,
  recordKeyRateLimit,
  selectOrderedCandidateKeys,
} from '../quota/index.js';
import {
  getAssistantProfile,
  getDecryptedUserApiKeys,
  getVoiceSettings,
} from '../settings/index.js';

export interface TtsSynthesisInput {
  text: string;
  gender?: AssistantGender | undefined;
  geminiVoice?: string | undefined;
  pitch?: number | undefined;
  rate?: number | undefined;
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/`+/g, '')
    .replace(/[*_~#>]+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/\.\.\./g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
}

function buildGeminiSpeechStyle(pitch: number, rate: number, styles: readonly string[]): string {
  const descriptors = ['natural Indonesian conversational accent'];
  if (pitch >= 12) descriptors.push('youthful, bright, high-spirited vocal tone');
  else if (pitch >= 4) descriptors.push('slightly lighter, clear, cheerful vocal tone');
  else if (pitch <= -6) descriptors.push('deeper, warm, rich chest-voiced tone');
  else if (pitch <= 0) descriptors.push('warm, soft, and intimate vocal tone');
  else descriptors.push('balanced warm and friendly vocal tone');

  if (rate >= 10) descriptors.push('lively, brisk upbeat speaking pace');
  else if (rate >= 3) descriptors.push('slightly faster, crisp conversational pace');
  else if (rate <= -10) descriptors.push('slow, calm, relaxed unhurried pace');
  else if (rate <= -2) descriptors.push('gentle relaxed speaking pace');

  if (styles.length > 0) {
    descriptors.push(`personality: ${styles.join(', ')}`);
  }
  return descriptors.join(', ');
}

function createAbortError(message = 'Permintaan TTS dibatalkan.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

async function prepareTtsRequestContext(userId: string, input: TtsSynthesisInput) {
  const cleaned = cleanTextForSpeech(input.text);
  if (!cleaned) {
    throw new ValidationError('Teks untuk dibacakan kosong.');
  }

  const [keys, profile, savedVoiceSettings] = await Promise.all([
    getDecryptedUserApiKeys(userId),
    getAssistantProfile(userId),
    getVoiceSettings(userId),
  ]);

  if (keys.length === 0) {
    throw new ValidationError(
      'API Key Gemini belum diatur. Tambahkan API Key Gemini di Pengaturan -> Token & Kuota.',
    );
  }

  const geminiVoice =
    input.geminiVoice && ALLOWED_GEMINI_VOICE_SET.has(input.geminiVoice)
      ? input.geminiVoice
      : savedVoiceSettings.geminiVoice;
  const pitch = Math.min(30, Math.max(-20, Math.round(input.pitch ?? savedVoiceSettings.pitch)));
  const rate = Math.min(30, Math.max(-25, Math.round(input.rate ?? savedVoiceSettings.rate)));
  const style = buildGeminiSpeechStyle(pitch, rate, profile.styles);
  const candidateKeys = await selectOrderedCandidateKeys(userId, keys);

  return { cleaned, geminiVoice, style, candidateKeys };
}

function buildTtsInteractionBody(cleaned: string, geminiVoice: string, style: string) {
  return {
    model: 'gemini-3.8-flash-lite-tts' as const,
    input: [
      {
        type: 'user_input' as const,
        content: [
          {
            type: 'text' as const,
            text: cleaned,
            annotations: [{ type: 'speech_metadata' as const, style }],
          },
        ],
      },
    ],
    response_format: { type: 'audio' as const },
    generation_config: {
      speech_config: [{ voice: geminiVoice }],
    },
  };
}

export async function synthesizeGeminiSpeech(
  userId: string,
  input: TtsSynthesisInput,
): Promise<{ buffer: Buffer; mimeType: string; tokenLabel: string }> {
  const { cleaned, geminiVoice, style, candidateKeys } = await prepareTtsRequestContext(
    userId,
    input,
  );
  const payload = buildTtsInteractionBody(cleaned, geminiVoice, style);
  let lastError: unknown = null;

  for (const currentKey of candidateKeys) {
    try {
      const ai = new GoogleGenAI({ apiKey: currentKey.apiKey, apiVersion: 'v1beta' });
      const interaction = await ai.interactions.create(payload, {
        timeout_ms: 15000,
        retries: { strategy: 'none' },
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('Gemini TTS tidak mengembalikan data audio.');
      }

      await clearGeminiCooldown(userId, currentKey.id);
      await recordGeminiRequest(userId, 'tts-preview', 450, false, currentKey.id);

      return {
        buffer: Buffer.from(audio.data, 'base64'),
        mimeType: audio.mime_type || 'audio/wav',
        tokenLabel: currentKey.label,
      };
    } catch (err) {
      lastError = err;
      const classification = classifyGeminiFailoverError(err);
      if (classification.shouldFailover) {
        await recordKeyRateLimit(userId, currentKey.id, {
          isDailyExhausted: classification.isDailyExhausted,
          cooldownMs: 60_000,
          errorMessage: classification.reason,
        });
      }
      logger.warn(
        { userId, tokenLabel: currentKey.label, reason: classification.reason },
        'Gemini TTS token failed, trying next token if available',
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Semua token Gemini TTS sedang mencapai batas kuota.');
}

export async function streamGeminiSpeech(
  userId: string,
  input: TtsSynthesisInput,
  signal?: AbortSignal,
): Promise<{
  stream: ReadableStream<Uint8Array>;
  mimeType: string;
  sampleRate: number;
  tokenLabel: string;
}> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const { cleaned, geminiVoice, style, candidateKeys } = await prepareTtsRequestContext(
    userId,
    input,
  );
  const payload = buildTtsInteractionBody(cleaned, geminiVoice, style);
  let lastError: unknown = null;

  for (const currentKey of candidateKeys) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    const streamAbort = new AbortController();
    const onExternalAbort = () => streamAbort.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    let handoffToStream = false;

    try {
      const ai = new GoogleGenAI({ apiKey: currentKey.apiKey, apiVersion: 'v1beta' });
      const interactionStream = await ai.interactions.create(
        { ...payload, stream: true },
        {
          timeout_ms: 20000,
          retries: { strategy: 'none' },
          signal: streamAbort.signal,
        },
      );

      const iterator = interactionStream[Symbol.asyncIterator]();
      let firstChunk: Uint8Array | null = null;
      let sampleRate = 24000;
      let mimeType = 'audio/l16';

      // Tunggu sampai chunk audio pertama tiba agar failover kunci API tetap berjalan sebelum HTTP 200 dikirim
      while (!firstChunk) {
        if (signal?.aborted || streamAbort.signal.aborted) {
          throw createAbortError();
        }
        const step = await iterator.next();
        if (step.done) break;
        const event = step.value;
        if (event.event_type === 'error') {
          throw new Error(event.error?.message || 'Gemini TTS stream gagal menghasilkan audio.');
        }
        if (event.event_type === 'step.delta' && event.delta.type === 'audio' && event.delta.data) {
          const decoded = Buffer.from(event.delta.data, 'base64');
          if (decoded.byteLength > 0) {
            firstChunk = new Uint8Array(decoded);
            if (event.delta.sample_rate && event.delta.sample_rate > 0) {
              sampleRate = event.delta.sample_rate;
            }
            if (event.delta.mime_type) {
              mimeType = event.delta.mime_type;
            }
          }
        }
      }

      if (!firstChunk) {
        await iterator.return?.().catch(() => undefined);
        throw new Error('Gemini TTS tidak mengembalikan data audio.');
      }

      await clearGeminiCooldown(userId, currentKey.id);
      await recordGeminiRequest(userId, 'tts-preview', 450, false, currentKey.id);

      const cleanupListeners = () => {
        signal?.removeEventListener('abort', onExternalAbort);
      };

      let firstDelivered = false;
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (!firstDelivered && firstChunk) {
            firstDelivered = true;
            controller.enqueue(firstChunk);
            return;
          }

          try {
            while (true) {
              if (streamAbort.signal.aborted) {
                cleanupListeners();
                controller.close();
                return;
              }
              const next = await iterator.next();
              if (next.done) {
                cleanupListeners();
                controller.close();
                return;
              }
              const ev = next.value;
              if (ev.event_type === 'error') {
                throw new Error(ev.error?.message || 'Gemini TTS stream error.');
              }
              if (ev.event_type === 'step.delta' && ev.delta.type === 'audio' && ev.delta.data) {
                const decoded = Buffer.from(ev.delta.data, 'base64');
                if (decoded.byteLength > 0) {
                  controller.enqueue(new Uint8Array(decoded));
                  return;
                }
              }
            }
          } catch (err) {
            cleanupListeners();
            if (streamAbort.signal.aborted) {
              controller.close();
              return;
            }
            logger.warn(
              { err, userId, tokenLabel: currentKey.label },
              'Gemini TTS stream interrupted mid-response',
            );
            controller.error(err);
          }
        },
        async cancel() {
          cleanupListeners();
          streamAbort.abort();
          try {
            await iterator.return?.();
          } catch {
            // ignore
          }
        },
      });

      handoffToStream = true;
      return {
        stream,
        mimeType,
        sampleRate,
        tokenLabel: currentKey.label,
      };
    } catch (err) {
      signal?.removeEventListener('abort', onExternalAbort);
      if (signal?.aborted) {
        throw createAbortError();
      }
      lastError = err;
      const classification = classifyGeminiFailoverError(err);
      if (classification.shouldFailover) {
        await recordKeyRateLimit(userId, currentKey.id, {
          isDailyExhausted: classification.isDailyExhausted,
          cooldownMs: 60_000,
          errorMessage: classification.reason,
        });
      }
      logger.warn(
        { userId, tokenLabel: currentKey.label, reason: classification.reason },
        'Gemini TTS stream token failed, trying next token if available',
      );
    } finally {
      if (!handoffToStream) {
        signal?.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Semua token Gemini TTS sedang mencapai batas kuota.');
}
