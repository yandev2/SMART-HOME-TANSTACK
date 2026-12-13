import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  ALLOWED_GEMINI_VOICE_SET,
  DEFAULT_ASSISTANT_PROFILE,
  GEMINI_VOICE_OPTIONS,
  MAX_API_KEYS_PER_USER,
  getDefaultVoiceSettings,
  sanitizeCustomAvatar,
  type AssistantGender,
  type AssistantProfile,
  type AvatarMode,
  type UiThemeSettings,
  type UiThemeStyle,
  type VoiceSettings,
} from '@repo/contracts';
import { cacheService } from '../cache/redis-cache.js';
import { ConflictError, NotFoundError, ValidationError } from '../common/errors.js';
import {
  decryptStoredApiKeys,
  encryptSecret,
  hashApiKeyFingerprint,
  maskApiKey,
  parseStoredApiKeys,
  serializeStoredApiKeys,
  type DecryptedApiKeyEntry,
  type StoredApiKeyEntry,
} from '../crypto/index.js';
import { clearGeminiCooldown, getUserQuotaSummary } from '../quota/index.js';
import { findUserSettings, upsertUserSettings } from './dal.js';

function formatPublicKeys(entries: readonly StoredApiKeyEntry[], updatedAt: Date | null) {
  const { summaryHint } = serializeStoredApiKeys(entries);
  return {
    hasKey: entries.length > 0,
    maskedKey: summaryHint,
    tokenCount: entries.length,
    maxTokens: MAX_API_KEYS_PER_USER,
    updatedAt: updatedAt ? updatedAt.toISOString() : null,
    keys: entries.map((item, idx) => ({
      id: item.id,
      label: item.label,
      maskedKey: item.maskedKey,
      addedAt: item.addedAt,
      priority: idx + 1,
      isPrimary: idx === 0,
    })),
  };
}

export async function getApiKeysSummary(userId: string) {
  const row = await findUserSettings(userId);
  const entries = parseStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);
  return formatPublicKeys(entries, row?.updatedAt ?? null);
}

export async function getDecryptedUserApiKeys(userId: string): Promise<DecryptedApiKeyEntry[]> {
  const row = await findUserSettings(userId);
  return decryptStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);
}

export async function addUserApiKey(
  userId: string,
  input: { apiKey: string; label?: string | undefined; makePrimary?: boolean | undefined },
) {
  const rawKey = input.apiKey.trim();
  if (!rawKey || rawKey.length < 20 || /\s/.test(rawKey)) {
    throw new ValidationError('Format API Key Gemini tidak valid.');
  }

  const row = await findUserSettings(userId);
  const entries = parseStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);

  if (entries.length >= MAX_API_KEYS_PER_USER) {
    throw new ValidationError(
      `Maksimal ${String(MAX_API_KEYS_PER_USER)} token per akun. Hapus salah satu token lama terlebih dahulu.`,
    );
  }

  const fingerprint = hashApiKeyFingerprint(rawKey, userId);
  const duplicate = entries.find((e) => e.fingerprint === fingerprint);
  if (duplicate) {
    throw new ConflictError(
      `Token ini sudah terdaftar sebagai "${duplicate.label}" (${duplicate.maskedKey}).`,
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey: rawKey });
    await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: 'ok',
      config: {
        maxOutputTokens: 1,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'API Key ditolak oleh Gemini.';
    throw new ValidationError(`Token gagal diverifikasi: ${msg}`);
  }

  const nextIndex = entries.length + 1;
  const customLabel = (input.label ?? '').trim();
  const newEntry: StoredApiKeyEntry = {
    id: `key_${crypto.randomBytes(6).toString('hex')}`,
    label:
      customLabel.slice(0, 40) ||
      (entries.length === 0 ? 'Token Utama #1' : `Token Cadangan #${String(nextIndex)}`),
    encryptedKey: encryptSecret(rawKey),
    maskedKey: maskApiKey(rawKey),
    fingerprint,
    addedAt: new Date().toISOString(),
  };

  const nextEntries =
    input.makePrimary || entries.length === 0 ? [newEntry, ...entries] : [...entries, newEntry];
  const { encryptedPayload, summaryHint } = serializeStoredApiKeys(nextEntries);

  const saved = await upsertUserSettings(userId, {
    encryptedGeminiApiKey: encryptedPayload,
    keyHint: summaryHint,
  });

  await clearGeminiCooldown(userId, newEntry.id);
  return formatPublicKeys(nextEntries, saved.updatedAt);
}

export async function patchUserApiKey(
  userId: string,
  input: {
    id: string;
    action: 'set-primary' | 'rename' | 'reset-cooldown';
    label?: string | undefined;
  },
) {
  const row = await findUserSettings(userId);
  const entries = parseStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);
  const targetIdx = entries.findIndex((e) => e.id === input.id);
  if (targetIdx === -1) {
    throw new NotFoundError('Token tidak ditemukan di akun kamu.');
  }

  if (input.action === 'reset-cooldown') {
    await clearGeminiCooldown(userId, input.id);
    return formatPublicKeys(entries, row?.updatedAt ?? null);
  }

  let nextEntries = [...entries];
  if (input.action === 'set-primary') {
    const [picked] = nextEntries.splice(targetIdx, 1);
    if (picked) {
      nextEntries = [picked, ...nextEntries];
      await clearGeminiCooldown(userId, picked.id);
    }
  } else if (input.action === 'rename' && input.label?.trim()) {
    const existing = nextEntries[targetIdx];
    if (existing) {
      nextEntries[targetIdx] = {
        ...existing,
        label: input.label.trim().slice(0, 40),
      };
    }
  }

  const { encryptedPayload, summaryHint } = serializeStoredApiKeys(nextEntries);
  const saved = await upsertUserSettings(userId, {
    encryptedGeminiApiKey: encryptedPayload,
    keyHint: summaryHint,
  });

  return formatPublicKeys(nextEntries, saved.updatedAt);
}

export async function deleteUserApiKey(userId: string, targetId?: string) {
  const row = await findUserSettings(userId);
  const entries = parseStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);
  const nextEntries = targetId ? entries.filter((e) => e.id !== targetId) : [];
  const { encryptedPayload, summaryHint } = serializeStoredApiKeys(nextEntries);
  const saved = await upsertUserSettings(userId, {
    encryptedGeminiApiKey: encryptedPayload,
    keyHint: summaryHint,
  });
  return formatPublicKeys(nextEntries, saved.updatedAt);
}

export async function getAssistantProfile(userId: string): Promise<AssistantProfile> {
  const row = await findUserSettings(userId);
  if (!row) return DEFAULT_ASSISTANT_PROFILE;

  const gender: AssistantGender = row.assistantGender === 'perempuan' ? 'perempuan' : 'laki-laki';
  const customAvatar = sanitizeCustomAvatar(row.customAvatarData);
  const avatarMode: AvatarMode = row.avatarMode === 'custom' && customAvatar ? 'custom' : 'default';

  return {
    name: row.assistantName?.trim() || DEFAULT_ASSISTANT_PROFILE.name,
    gender,
    styles:
      Array.isArray(row.assistantStyles) && row.assistantStyles.length > 0
        ? row.assistantStyles
        : DEFAULT_ASSISTANT_PROFILE.styles,
    description: row.assistantDescription ?? '',
    avatarMode,
    customAvatar,
  };
}

export async function updateAssistantProfile(
  userId: string,
  input: {
    name: string;
    gender: AssistantGender;
    styles: readonly string[];
    description: string;
    avatarMode?: AvatarMode | undefined;
    customAvatar?: unknown;
  },
): Promise<AssistantProfile> {
  const existingRow = await findUserSettings(userId);
  const previousGender: AssistantGender =
    existingRow?.assistantGender === 'perempuan' ? 'perempuan' : 'laki-laki';

  const patch: Parameters<typeof upsertUserSettings>[1] = {
    assistantName: input.name.trim(),
    assistantGender: input.gender,
    assistantStyles: [...input.styles],
    assistantDescription: input.description.trim(),
  };

  if (
    previousGender !== input.gender &&
    existingRow?.voiceSettings &&
    typeof existingRow.voiceSettings === 'object'
  ) {
    const currentVoice = await getVoiceSettings(userId);
    const currentOption = GEMINI_VOICE_OPTIONS.find((v) => v.id === currentVoice.geminiVoice);
    if (currentOption && currentOption.gender !== input.gender) {
      const nextDefaults = getDefaultVoiceSettings(input.gender);
      patch.voiceSettings = {
        ...currentVoice,
        geminiVoice: nextDefaults.geminiVoice,
        pitch: nextDefaults.pitch,
      };
    }
  }

  if (input.avatarMode !== undefined || input.customAvatar !== undefined) {
    const sanitizedAvatar =
      input.customAvatar !== undefined ? sanitizeCustomAvatar(input.customAvatar) : undefined;
    const requestedMode: AvatarMode = input.avatarMode === 'custom' ? 'custom' : 'default';
    if (requestedMode === 'custom' && sanitizedAvatar === null) {
      throw new ValidationError('Data gambar custom avatar tidak valid atau terlalu besar.');
    }
    patch.avatarMode = requestedMode;
    if (sanitizedAvatar !== undefined) {
      patch.customAvatarData = sanitizedAvatar;
    }
  }

  await upsertUserSettings(userId, patch);
  return getAssistantProfile(userId);
}

export async function getVoiceSettings(userId: string): Promise<VoiceSettings> {
  const row = await findUserSettings(userId);
  const gender: AssistantGender = row?.assistantGender === 'perempuan' ? 'perempuan' : 'laki-laki';
  const defaults = getDefaultVoiceSettings(gender);
  const raw = row?.voiceSettings;
  if (!raw || typeof raw !== 'object') return defaults;

  const obj = raw as Record<string, unknown>;
  const geminiVoice =
    typeof obj.geminiVoice === 'string' && ALLOWED_GEMINI_VOICE_SET.has(obj.geminiVoice)
      ? obj.geminiVoice
      : defaults.geminiVoice;
  const pitch =
    typeof obj.pitch === 'number' && Number.isFinite(obj.pitch)
      ? Math.min(30, Math.max(-20, Math.round(obj.pitch)))
      : defaults.pitch;
  const rate =
    typeof obj.rate === 'number' && Number.isFinite(obj.rate)
      ? Math.min(30, Math.max(-25, Math.round(obj.rate)))
      : defaults.rate;
  const warmEq = typeof obj.warmEq === 'boolean' ? obj.warmEq : defaults.warmEq;

  return { geminiVoice, pitch, rate, warmEq };
}

export async function updateVoiceSettings(
  userId: string,
  input: VoiceSettings,
): Promise<VoiceSettings> {
  const existingRow = await findUserSettings(userId);
  const gender: AssistantGender =
    existingRow?.assistantGender === 'perempuan' ? 'perempuan' : 'laki-laki';
  const fallbackVoice = getDefaultVoiceSettings(gender).geminiVoice;

  const sanitized: VoiceSettings = {
    geminiVoice: ALLOWED_GEMINI_VOICE_SET.has(input.geminiVoice)
      ? input.geminiVoice
      : fallbackVoice,
    pitch: Math.min(30, Math.max(-20, Math.round(input.pitch))),
    rate: Math.min(30, Math.max(-25, Math.round(input.rate))),
    warmEq: Boolean(input.warmEq),
  };

  await upsertUserSettings(userId, { voiceSettings: sanitized });
  return sanitized;
}

export async function getQuotaReport(userId: string) {
  const row = await findUserSettings(userId);
  const storedKeys = parseStoredApiKeys(row?.encryptedGeminiApiKey, row?.keyHint, userId);
  return getUserQuotaSummary(userId, storedKeys);
}

function uiThemeCacheKey(userId: string): string {
  return `ui-theme:${userId}`;
}

export function normalizeUiThemeStyle(raw: unknown): UiThemeStyle {
  return raw === 'glassmorph' ? 'glassmorph' : 'solid';
}

export async function getUiThemeSettings(userId: string): Promise<UiThemeSettings> {
  const cached = await cacheService.getJson<UiThemeSettings>(uiThemeCacheKey(userId));
  if (cached) {
    return { style: normalizeUiThemeStyle(cached.style) };
  }
  const row = await findUserSettings(userId);
  const settings: UiThemeSettings = { style: normalizeUiThemeStyle(row?.uiThemeStyle) };
  await cacheService.setJson(uiThemeCacheKey(userId), settings, 300);
  return settings;
}

export async function updateUiThemeSettings(
  userId: string,
  input: UiThemeSettings,
): Promise<UiThemeSettings> {
  const settings: UiThemeSettings = { style: normalizeUiThemeStyle(input.style) };
  await upsertUserSettings(userId, { uiThemeStyle: settings.style });
  await cacheService.setJson(uiThemeCacheKey(userId), settings, 300);
  return settings;
}
