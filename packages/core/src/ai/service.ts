import {
  ALLOWED_GEMINI_VOICE_SET,
  type ActionLogDto,
  type AvatarEmotion,
  type ChatMessageDto,
} from '@repo/contracts';
import { logger } from '@repo/logger';
import { ValidationError } from '../common/errors.js';
import { listControllers } from '../controllers/index.js';
import { listDevices } from '../devices/index.js';
import { listPresets } from '../presets/index.js';
import {
  GEMINI_FREE_TIER_LIMITS,
  archiveDeletedChatQuota,
  classifyGeminiFailoverError,
  getPacificQuotaWindow,
  recordGeminiRequest,
  recordKeyRateLimit,
  selectOrderedCandidateKeys,
} from '../quota/index.js';
import { countTodayAssistantCount } from '../quota/dal.js';
import { listRooms } from '../rooms/index.js';
import { listDeviceSchedules } from '../schedules/index.js';
import {
  getAssistantProfile,
  getDecryptedUserApiKeys,
  getVoiceSettings,
} from '../settings/index.js';
import { listWledDevices, listWledPresets } from '../wled/index.js';
import { deleteAllChatMessages, insertChatMessage, listChatMessages } from './chat-dal.js';
import { detectEmotionFromStreamText } from './emotion.js';
import {
  streamSmartHomeAssistant,
  streamSmartHomeLiveAssistant,
  type AssistantRunResult,
} from './gemini.js';

export async function getChatHistory(userId: string): Promise<ChatMessageDto[]> {
  return listChatMessages(userId, 100);
}

export async function clearChatHistory(userId: string): Promise<void> {
  const { dayStartMs } = getPacificQuotaWindow();
  const todayCount = await countTodayAssistantCount(userId, new Date(dayStartMs));
  if (todayCount > 0) {
    await archiveDeletedChatQuota(
      userId,
      todayCount,
      todayCount * GEMINI_FREE_TIER_LIMITS.ESTIMATED_TOKENS_PER_CHAT,
    );
  }
  await deleteAllChatMessages(userId);
}

export async function streamAssistantChat(
  userId: string,
  input: {
    message: string;
    voiceMode?: boolean | undefined;
    geminiVoice?: string | undefined;
    voicePitch?: number | undefined;
    voiceRate?: number | undefined;
    abortSignal?: AbortSignal | undefined;
  },
  sendEvent: (payload: Record<string, unknown>) => void,
): Promise<void> {
  const messageText = input.message.trim();
  if (!messageText) {
    throw new ValidationError('Pesan tidak boleh kosong.');
  }

  const [
    rooms,
    controllers,
    devices,
    presets,
    wledDevices,
    wledPresets,
    schedules,
    profile,
    savedVoiceSettings,
    keys,
    history,
  ] = await Promise.all([
    listRooms(userId),
    listControllers(userId),
    listDevices(userId),
    listPresets(userId),
    listWledDevices(userId),
    listWledPresets(userId),
    listDeviceSchedules(userId),
    getAssistantProfile(userId),
    getVoiceSettings(userId),
    getDecryptedUserApiKeys(userId),
    listChatMessages(userId, 10),
  ]);

  const resolvedGeminiVoice =
    input.geminiVoice && ALLOWED_GEMINI_VOICE_SET.has(input.geminiVoice)
      ? input.geminiVoice
      : savedVoiceSettings.geminiVoice;
  const resolvedVoicePitch = input.voicePitch ?? savedVoiceSettings.pitch;
  const resolvedVoiceRate = input.voiceRate ?? savedVoiceSettings.rate;

  if (keys.length === 0) {
    throw new ValidationError(
      'API Key Gemini kamu belum diatur. Buka menu Pengaturan -> Token & Kuota untuk menambahkan Gemini API Key.',
    );
  }

  const candidateKeys = await selectOrderedCandidateKeys(userId, keys);
  const useLiveNativeAudio = Boolean(input.voiceMode);

  const userInsertPromise = insertChatMessage({
    userId,
    role: 'user',
    content: messageText,
    actions: [],
  });

  let aiResult: AssistantRunResult | null = null;
  let usedKey = candidateKeys[0];
  if (!usedKey) {
    throw new ValidationError('Tidak ada token Gemini yang tersedia.');
  }
  let lastError: unknown = null;
  let currentEmotion: AvatarEmotion = detectEmotionFromStreamText('', messageText);
  let accumulatedTextForEmotion = '';

  const emitTextAndDetectEmotion = (delta: string) => {
    accumulatedTextForEmotion += delta;
    const nextEmotion = detectEmotionFromStreamText(accumulatedTextForEmotion, messageText);
    if (nextEmotion !== currentEmotion) {
      currentEmotion = nextEmotion;
      sendEvent({ type: 'emotion', emotion: nextEmotion });
    }
    sendEvent({ type: 'delta', text: delta });
  };

  if (currentEmotion !== 'neutral') {
    sendEvent({ type: 'emotion', emotion: currentEmotion });
  }

  for (let idx = 0; idx < candidateKeys.length; idx++) {
    const currentKey = candidateKeys[idx];
    if (!currentKey) continue;
    usedKey = currentKey;
    let emittedOutput = false;
    let emittedAudio = false;
    let emittedText = false;
    accumulatedTextForEmotion = '';

    try {
      if (useLiveNativeAudio) {
        try {
          aiResult = await streamSmartHomeLiveAssistant({
            apiKey: currentKey.apiKey,
            assistantProfile: profile,
            geminiVoice: resolvedGeminiVoice,
            voicePitch: resolvedVoicePitch,
            voiceRate: resolvedVoiceRate,
            userId,
            message: messageText,
            history,
            rooms,
            controllers,
            devices,
            presets,
            wledDevices,
            wledPresets,
            schedules,
            abortSignal: input.abortSignal,
            onStatus: (text) => sendEvent({ type: 'status', text }),
            onActions: (actions: ActionLogDto[]) => {
              emittedOutput = true;
              sendEvent({ type: 'actions', actions });
            },
            onTextDelta: (text) => {
              emittedOutput = true;
              emittedText = true;
              emitTextAndDetectEmotion(text);
            },
            onAudioChunk: (base64Pcm, sampleRate) => {
              emittedOutput = true;
              emittedAudio = true;
              sendEvent({ type: 'audio', data: base64Pcm, sampleRate });
            },
          });
        } catch (liveErr) {
          if (emittedAudio) throw liveErr;

          const classification = classifyGeminiFailoverError(liveErr);
          if (!emittedOutput && classification.shouldFailover && idx + 1 < candidateKeys.length) {
            throw liveErr;
          }

          logger.warn(
            { userId, tokenLabel: currentKey.label, err: String(liveErr) },
            'Gemini Live failed, falling back to Gemini Text Stream',
          );
          if (emittedText) sendEvent({ type: 'reset_stream' });
          accumulatedTextForEmotion = '';
          currentEmotion = detectEmotionFromStreamText('', messageText);

          aiResult = await streamSmartHomeAssistant({
            apiKey: currentKey.apiKey,
            assistantProfile: profile,
            userId,
            message: messageText,
            history,
            rooms,
            controllers,
            devices,
            presets,
            wledDevices,
            wledPresets,
            schedules,
            abortSignal: input.abortSignal,
            onStatus: (text) => sendEvent({ type: 'status', text }),
            onActions: (actions) => {
              emittedOutput = true;
              sendEvent({ type: 'actions', actions });
            },
            onTextDelta: (text) => {
              emittedOutput = true;
              emittedText = true;
              emitTextAndDetectEmotion(text);
            },
          });
        }
      } else {
        aiResult = await streamSmartHomeAssistant({
          apiKey: currentKey.apiKey,
          assistantProfile: profile,
          userId,
          message: messageText,
          history,
          rooms,
          controllers,
          devices,
          presets,
          wledDevices,
          wledPresets,
          schedules,
          abortSignal: input.abortSignal,
          onStatus: (text) => sendEvent({ type: 'status', text }),
          onActions: (actions) => {
            emittedOutput = true;
            sendEvent({ type: 'actions', actions });
          },
          onTextDelta: (text) => {
            emittedOutput = true;
            emitTextAndDetectEmotion(text);
          },
        });
      }

      break;
    } catch (attemptErr) {
      lastError = attemptErr;
      const classification = classifyGeminiFailoverError(attemptErr);
      if (classification.shouldFailover) {
        await recordKeyRateLimit(userId, currentKey.id, {
          isDailyExhausted: classification.isDailyExhausted,
          cooldownMs: 60_000,
          errorMessage: classification.reason,
        });
      }
      const nextKey = candidateKeys[idx + 1];
      if (!emittedOutput && nextKey) {
        sendEvent({ type: 'status', text: `Beralih otomatis ke ${nextKey.label}...` });
        continue;
      }
      throw attemptErr;
    }
  }

  if (!aiResult) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Semua token Gemini sedang mencapai batas kuota.');
  }

  const [userMsg, assistantMsg] = await Promise.all([
    userInsertPromise,
    insertChatMessage({
      userId,
      role: 'assistant',
      content: aiResult.reply,
      actions: aiResult.actions,
    }),
  ]);

  await recordGeminiRequest(
    userId,
    useLiveNativeAudio ? 'live-voice' : 'chat-text',
    1800 + Math.ceil((aiResult.reply?.length ?? 0) / 4),
    true,
    usedKey.id,
  );

  const finalEmotion = detectEmotionFromStreamText(aiResult.reply, messageText);

  sendEvent({
    type: 'done',
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    reply: aiResult.reply,
    actions: aiResult.actions,
    emotion: finalEmotion,
    tokenUsed: {
      id: usedKey.id,
      label: usedKey.label,
      maskedKey: usedKey.maskedKey,
    },
  });
}
