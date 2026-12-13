import { z } from 'zod';
import { ASSISTANT_GENDERS, AVATAR_MODES, UI_THEME_STYLES } from './constants.js';

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Pesan tidak boleh kosong').max(2000),
  voiceMode: z.boolean().optional(),
  geminiVoice: z.string().trim().max(40).optional(),
  voicePitch: z.number().min(-20).max(30).optional(),
  voiceRate: z.number().min(-25).max(30).optional(),
});

export const ttsRequestSchema = z.object({
  text: z.string().trim().min(1, 'Teks untuk dibacakan kosong').max(1200),
  gender: z.enum(ASSISTANT_GENDERS).optional(),
  geminiVoice: z.string().trim().max(40).optional(),
  pitch: z.number().min(-20).max(30).optional(),
  rate: z.number().min(-25).max(30).optional(),
});

export const addApiKeySchema = z.object({
  apiKey: z.string().trim().min(20, 'Format API Key Gemini tidak valid').max(200),
  label: z.string().trim().max(40).optional(),
  makePrimary: z.boolean().optional(),
});

export const patchApiKeySchema = z.object({
  id: z.string().trim().min(1, 'ID token wajib disertakan'),
  action: z.enum(['set-primary', 'rename', 'reset-cooldown']),
  label: z.string().trim().max(40).optional(),
});

export const updateAssistantProfileSchema = z.object({
  name: z.string().trim().min(1, 'Nama asisten wajib diisi').max(40),
  gender: z.enum(ASSISTANT_GENDERS),
  styles: z.array(z.string().trim().min(1)).min(1, 'Pilih minimal 1 gaya bicara').max(10),
  description: z.string().trim().max(500).default(''),
  avatarMode: z.enum(AVATAR_MODES).optional(),
  customAvatar: z.unknown().optional(),
});

export const updateVoiceSettingsSchema = z.object({
  geminiVoice: z.string().trim().min(1).max(40),
  pitch: z.number().int().min(-20).max(30),
  rate: z.number().int().min(-25).max(30),
  warmEq: z.boolean(),
});

export const avatarFetchSchema = z.object({
  url: z.string().trim().url('Format URL gambar tidak valid').max(2000),
});

export const updateThemeSettingsSchema = z.object({
  style: z.enum(UI_THEME_STYLES),
});

export type UpdateThemeSettingsInput = z.infer<typeof updateThemeSettingsSchema>;
