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

export async function synthesizeGeminiSpeech(
  userId: string,
  input: {
    text: string;
    gender?: AssistantGender | undefined;
    geminiVoice?: string | undefined;
    pitch?: number | undefined;
    rate?: number | undefined;
  },
): Promise<{ buffer: Buffer; mimeType: string; tokenLabel: string }> {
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
  let lastError: unknown = null;

  for (const currentKey of candidateKeys) {
    try {
      const ai = new GoogleGenAI({ apiKey: currentKey.apiKey, apiVersion: 'v1beta' });
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: cleaned,
                  annotations: [{ type: 'speech_metadata', style }],
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: geminiVoice }],
          },
        },
        {
          timeout_ms: 15000,
          retries: { strategy: 'none' },
        },
      );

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
