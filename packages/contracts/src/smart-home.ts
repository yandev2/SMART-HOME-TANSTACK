import { z } from 'zod';
import {
  SCHEDULE_ACTIONS,
  SCHEDULE_KINDS,
  SCHEDULE_TARGET_TYPES,
  WLED_EFFECTS,
  type ScheduleAction,
  type ScheduleKind,
  type ScheduleTargetType,
} from './constants.js';

export const createRoomSchema = z.object({
  name: z.string().trim().min(1, 'Nama ruangan wajib diisi').max(60),
});

export const updateRoomSchema = createRoomSchema;

export const createControllerSchema = z.object({
  name: z.string().trim().min(1, 'Nama NodeMCU wajib diisi').max(60),
});

export const updateControllerSchema = createControllerSchema;

export const createDeviceSchema = z.object({
  name: z.string().trim().min(1, 'Nama perangkat wajib diisi').max(80),
  roomId: z.string().uuid().nullable().optional(),
  controllerId: z.string().uuid().nullable().optional(),
  aliases: z.string().trim().max(200).default(''),
  gpioPin: z.number().int().min(0).max(16).default(5),
  activeLow: z.boolean().default(true),
  isOn: z.boolean().optional(),
});

export const updateDeviceSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  roomId: z.string().uuid().nullable().optional(),
  controllerId: z.string().uuid().nullable().optional(),
  aliases: z.string().trim().max(200).optional(),
  gpioPin: z.number().int().min(0).max(16).optional(),
  activeLow: z.boolean().optional(),
  isOn: z.boolean().optional(),
});

export const createPresetSchema = z.object({
  name: z.string().trim().min(1, 'Nama mode kombinasi wajib diisi').max(80),
  roomId: z.string().uuid().nullable().optional(),
  keywords: z.string().trim().max(200).default(''),
  deviceIds: z.array(z.string().uuid()).default([]),
  turnOffOthers: z.boolean().default(true),
});

export const updatePresetSchema = createPresetSchema;

export const createWledDeviceSchema = z.object({
  name: z.string().trim().min(1, 'Nama lampu LED wajib diisi').max(80),
  roomId: z.string().uuid().nullable().optional(),
  aliases: z.string().trim().max(200).default(''),
  gpioPin: z.number().int().min(0).max(16).default(2),
  ledCount: z.number().int().min(1).max(300).default(60),
});

export const updateWledDeviceSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  roomId: z.string().uuid().nullable().optional(),
  aliases: z.string().trim().max(200).optional(),
  gpioPin: z.number().int().min(0).max(16).optional(),
  ledCount: z.number().int().min(1).max(300).optional(),
  isOn: z.boolean().optional(),
  brightness: z.number().int().min(1).max(255).optional(),
  colorHex: z
    .string()
    .trim()
    .regex(/^#?[0-9a-fA-F]{6}$/, 'Format warna Hex tidak valid')
    .optional(),
  effect: z.enum(WLED_EFFECTS).optional(),
  speed: z.number().int().min(0).max(255).optional(),
  smoothness: z.number().int().min(0).max(255).optional(),
  activePresetId: z.string().uuid().nullable().optional(),
});

export const createWledPresetSchema = z.object({
  wledDeviceId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1, 'Nama preset LED wajib diisi').max(80),
  keywords: z.string().trim().max(200).default(''),
  isOn: z.boolean().default(true),
  colorHex: z
    .string()
    .trim()
    .regex(/^#?[0-9a-fA-F]{6}$/)
    .default('#A855F7'),
  brightness: z.number().int().min(1).max(255).default(180),
  effect: z.enum(WLED_EFFECTS).default('solid'),
  speed: z.number().int().min(0).max(255).default(128),
  smoothness: z.number().int().min(0).max(255).default(160),
});

export const updateWledPresetSchema = createWledPresetSchema.partial();

const timeHHmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduleWledPayloadSchema = z.object({
  colorHex: z
    .string()
    .trim()
    .regex(/^#?[0-9a-fA-F]{6}$/)
    .optional(),
  brightness: z.number().int().min(1).max(255).optional(),
  effect: z.enum(WLED_EFFECTS).optional(),
  speed: z.number().int().min(0).max(255).optional(),
});

export type ScheduleWledPayload = z.infer<typeof scheduleWledPayloadSchema>;

const baseScheduleObjectSchema = z.object({
  name: z.string().trim().min(1, 'Nama jadwal wajib diisi').max(80),
  targetType: z.enum(SCHEDULE_TARGET_TYPES),
  deviceId: z.string().uuid().nullable().optional(),
  wledDeviceId: z.string().uuid().nullable().optional(),
  roomId: z.string().uuid().nullable().optional(),
  scheduleKind: z.enum(SCHEDULE_KINDS).default('on_off_window'),
  singleAction: z.enum(SCHEDULE_ACTIONS).default('on'),
  turnOnTime: z.string().trim().regex(timeHHmmRegex, 'Format jam harus HH:mm (contoh 18:00)'),
  turnOffTime: z
    .string()
    .trim()
    .regex(timeHHmmRegex, 'Format jam mati harus HH:mm (contoh 06:00)')
    .nullable()
    .optional(),
  daysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .min(1, 'Pilih minimal 1 hari')
    .max(7)
    .default([0, 1, 2, 3, 4, 5, 6]),
  runOnce: z.boolean().default(false),
  timezone: z.string().trim().min(3).max(60).default('Asia/Jakarta'),
  wledPayload: scheduleWledPayloadSchema.nullable().optional(),
  isEnabled: z.boolean().default(true),
});

export const createScheduleSchema = baseScheduleObjectSchema.superRefine((val, ctx) => {
  if (val.targetType === 'device' && !val.deviceId) {
    ctx.addIssue({
      code: 'custom',
      path: ['deviceId'],
      message: 'Pilih perangkat switch relay target.',
    });
  }
  if (val.targetType === 'wled' && !val.wledDeviceId) {
    ctx.addIssue({
      code: 'custom',
      path: ['wledDeviceId'],
      message: 'Pilih unit WLED target.',
    });
  }
  if (val.targetType === 'room' && !val.roomId) {
    ctx.addIssue({
      code: 'custom',
      path: ['roomId'],
      message: 'Pilih ruangan target.',
    });
  }
  if (val.scheduleKind === 'on_off_window') {
    if (!val.turnOffTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['turnOffTime'],
        message: 'Jam mati wajib diisi untuk jadwal nyala & mati otomatis.',
      });
    } else if (val.turnOffTime === val.turnOnTime) {
      ctx.addIssue({
        code: 'custom',
        path: ['turnOffTime'],
        message: 'Jam mati tidak boleh sama persis dengan jam nyala.',
      });
    }
  }
});

export const updateScheduleSchema = baseScheduleObjectSchema.partial();

export const testScheduleSchema = z.object({
  action: z.enum(SCHEDULE_ACTIONS).default('on'),
});

export interface RoomDto {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly createdAt: string;
}

export interface ControllerDto {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly apiToken: string;
  readonly lastSeen: string | null;
  readonly createdAt: string;
}

export interface DeviceDto {
  readonly id: string;
  readonly userId: string;
  readonly roomId: string | null;
  readonly controllerId: string | null;
  readonly name: string;
  readonly aliases: string;
  readonly gpioPin: number;
  readonly activeLow: boolean;
  readonly isOn: boolean;
  readonly updatedAt: string;
}

export interface PresetDto {
  readonly id: string;
  readonly userId: string;
  readonly roomId: string | null;
  readonly name: string;
  readonly keywords: string;
  readonly deviceIds: readonly string[];
  readonly turnOffOthers: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WledDeviceDto {
  readonly id: string;
  readonly userId: string;
  readonly roomId: string | null;
  readonly name: string;
  readonly aliases: string;
  readonly apiToken: string;
  readonly gpioPin: number;
  readonly ledCount: number;
  readonly isOn: boolean;
  readonly brightness: number;
  readonly colorHex: string;
  readonly effect: (typeof WLED_EFFECTS)[number];
  readonly speed: number;
  readonly smoothness: number;
  readonly activePresetId: string | null;
  readonly lastSeen: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WledPresetDto {
  readonly id: string;
  readonly userId: string;
  readonly wledDeviceId: string | null;
  readonly name: string;
  readonly keywords: string;
  readonly isOn: boolean;
  readonly colorHex: string;
  readonly brightness: number;
  readonly effect: (typeof WLED_EFFECTS)[number];
  readonly speed: number;
  readonly smoothness: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ActionLogDto {
  readonly device_id: string;
  readonly device_name: string;
  readonly is_on: boolean;
  readonly kind?: 'switch' | 'wled' | 'schedule';
  readonly color_hex?: string;
  readonly effect?: string;
  readonly brightness?: number;
  readonly preset_name?: string;
  readonly schedule_summary?: string;
}

export interface DeviceScheduleDto {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly targetType: ScheduleTargetType;
  readonly deviceId: string | null;
  readonly wledDeviceId: string | null;
  readonly roomId: string | null;
  readonly scheduleKind: ScheduleKind;
  readonly singleAction: ScheduleAction;
  readonly turnOnTime: string;
  readonly turnOffTime: string | null;
  readonly daysOfWeek: readonly number[];
  readonly runOnce: boolean;
  readonly timezone: string;
  readonly wledPayload: ScheduleWledPayload | null;
  readonly isEnabled: boolean;
  readonly lastTriggeredOnKey: string | null;
  readonly lastTriggeredOffKey: string | null;
  readonly lastExecutedAt: string | null;
  readonly lastStatus: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ScheduleExecutionLogDto {
  readonly id: string;
  readonly userId: string;
  readonly scheduleId: string;
  readonly scheduleName: string;
  readonly action: ScheduleAction;
  readonly status: 'success' | 'error';
  readonly source: string;
  readonly message: string;
  readonly executedAt: string;
}

export interface ScheduleWorkerStatusDto {
  readonly online: boolean;
  readonly mode: 'bullmq-redis' | 'local-ticker' | 'offline';
  readonly redisActive: boolean;
  readonly lastHeartbeatAt: string | null;
}

export interface ChatMessageDto {
  readonly id: string;
  readonly userId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly actions: readonly ActionLogDto[];
  readonly createdAt: string;
}
