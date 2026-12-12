import {
  SCHEDULE_ACTIONS,
  SCHEDULE_KINDS,
  SCHEDULE_TARGET_TYPES,
  clampWledByte,
  isValidWledEffect,
  sanitizeHexColor,
  scheduleWledPayloadSchema,
  type DeviceScheduleDto,
  type ScheduleAction,
  type ScheduleExecutionLogDto,
  type ScheduleKind,
  type ScheduleTargetType,
  type ScheduleWledPayload,
  type ScheduleWorkerStatusDto,
} from '@repo/contracts';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';
import { cacheService } from '../cache/redis-cache.js';
import { NotFoundError, ValidationError } from '../common/errors.js';
import { findDeviceById, listDevicesByUser, updateDeviceRecord } from '../devices/dal.js';
import { realtimeBus } from '../realtime/event-bus.js';
import { findRoomById } from '../rooms/dal.js';
import { findWledDeviceById, updateWledDeviceRecord } from '../wled/dal.js';
import {
  deleteDeviceScheduleById,
  findDeviceScheduleById,
  insertDeviceSchedule,
  insertScheduleExecutionLog,
  listAllEnabledDeviceSchedules,
  listDeviceSchedulesByUser,
  listScheduleExecutionLogsByUser,
  updateDeviceScheduleRecord,
} from './dal.js';
import { evaluateDueActionsForSchedule } from './evaluator.js';

const ACTIVE_SCHEDULES_CACHE_KEY = 'smart-home:schedules:active:v1';
const WORKER_HEARTBEAT_CACHE_KEY = 'smart-home:worker:heartbeat:v1';
const SCHEDULE_CACHE_TTL_SECONDS = 120;

function userSchedulesCacheKey(userId: string): string {
  return `smart-home:schedules:user:${userId}:v1`;
}

function toTargetType(val: string): ScheduleTargetType {
  return (SCHEDULE_TARGET_TYPES as readonly string[]).includes(val)
    ? (val as ScheduleTargetType)
    : 'device';
}

function toScheduleKind(val: string): ScheduleKind {
  return (SCHEDULE_KINDS as readonly string[]).includes(val)
    ? (val as ScheduleKind)
    : 'on_off_window';
}

function toScheduleAction(val: string): ScheduleAction {
  return (SCHEDULE_ACTIONS as readonly string[]).includes(val) ? (val as ScheduleAction) : 'on';
}

function sanitizeWledPayload(raw: unknown): ScheduleWledPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = scheduleWledPayloadSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  const result: {
    colorHex?: string;
    brightness?: number;
    effect?: ScheduleWledPayload['effect'];
    speed?: number;
  } = {};
  if (data.colorHex) result.colorHex = sanitizeHexColor(data.colorHex);
  if (typeof data.brightness === 'number') {
    result.brightness = clampWledByte(data.brightness, 1, 255, 180);
  }
  if (data.effect && isValidWledEffect(data.effect)) result.effect = data.effect;
  if (typeof data.speed === 'number') {
    result.speed = clampWledByte(data.speed, 0, 255, 128);
  }
  return Object.keys(result).length > 0 ? result : null;
}

function toScheduleDto(
  row: Awaited<ReturnType<typeof listDeviceSchedulesByUser>>[number],
): DeviceScheduleDto {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    targetType: toTargetType(row.targetType),
    deviceId: row.deviceId,
    wledDeviceId: row.wledDeviceId,
    roomId: row.roomId,
    scheduleKind: toScheduleKind(row.scheduleKind),
    singleAction: toScheduleAction(row.singleAction),
    turnOnTime: row.turnOnTime,
    turnOffTime: row.turnOffTime,
    daysOfWeek: Array.isArray(row.daysOfWeek) ? row.daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
    runOnce: row.runOnce,
    timezone: row.timezone || 'Asia/Jakarta',
    wledPayload: sanitizeWledPayload(row.wledPayload),
    isEnabled: row.isEnabled,
    lastTriggeredOnKey: row.lastTriggeredOnKey,
    lastTriggeredOffKey: row.lastTriggeredOffKey,
    lastExecutedAt: row.lastExecutedAt ? row.lastExecutedAt.toISOString() : null,
    lastStatus: row.lastStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toLogDto(
  row: Awaited<ReturnType<typeof listScheduleExecutionLogsByUser>>[number],
): ScheduleExecutionLogDto {
  return {
    id: row.id,
    userId: row.userId,
    scheduleId: row.scheduleId,
    scheduleName: row.scheduleName,
    action: toScheduleAction(row.action),
    status: row.status === 'error' ? 'error' : 'success',
    source: row.source,
    message: row.message,
    executedAt: row.executedAt.toISOString(),
  };
}

async function invalidateScheduleCaches(userId: string): Promise<void> {
  await Promise.all([
    cacheService.del(ACTIVE_SCHEDULES_CACHE_KEY),
    cacheService.del(userSchedulesCacheKey(userId)),
  ]);
}

async function validateScheduleTargetOwnership(
  userId: string,
  targetType: ScheduleTargetType,
  ids: {
    deviceId?: string | null | undefined;
    wledDeviceId?: string | null | undefined;
    roomId?: string | null | undefined;
  },
): Promise<{ deviceId: string | null; wledDeviceId: string | null; roomId: string | null }> {
  if (targetType === 'device') {
    if (!ids.deviceId) throw new ValidationError('Pilih perangkat switch relay target.');
    const dev = await findDeviceById(userId, ids.deviceId);
    if (!dev) throw new NotFoundError('Perangkat switch target tidak ditemukan.');
    return { deviceId: dev.id, wledDeviceId: null, roomId: null };
  }
  if (targetType === 'wled') {
    if (!ids.wledDeviceId) throw new ValidationError('Pilih unit WLED target.');
    const wled = await findWledDeviceById(userId, ids.wledDeviceId);
    if (!wled) throw new NotFoundError('Unit WLED target tidak ditemukan.');
    return { deviceId: null, wledDeviceId: wled.id, roomId: null };
  }
  if (!ids.roomId) throw new ValidationError('Pilih ruangan target.');
  const room = await findRoomById(userId, ids.roomId);
  if (!room) throw new NotFoundError('Ruangan target tidak ditemukan.');
  return { deviceId: null, wledDeviceId: null, roomId: room.id };
}

export async function listDeviceSchedules(userId: string): Promise<DeviceScheduleDto[]> {
  const cached = await cacheService.getJson<DeviceScheduleDto[]>(userSchedulesCacheKey(userId));
  if (cached) return cached;

  const rows = await listDeviceSchedulesByUser(userId);
  const items = rows.map(toScheduleDto);
  await cacheService.setJson(userSchedulesCacheKey(userId), items, SCHEDULE_CACHE_TTL_SECONDS);
  return items;
}

export async function listAllActiveSchedulesCached(): Promise<DeviceScheduleDto[]> {
  const cached = await cacheService.getJson<DeviceScheduleDto[]>(ACTIVE_SCHEDULES_CACHE_KEY);
  if (cached) return cached;

  const rows = await listAllEnabledDeviceSchedules();
  const items = rows.map(toScheduleDto);
  await cacheService.setJson(ACTIVE_SCHEDULES_CACHE_KEY, items, SCHEDULE_CACHE_TTL_SECONDS);
  return items;
}

export async function listScheduleLogs(
  userId: string,
  limit = 25,
): Promise<ScheduleExecutionLogDto[]> {
  const rows = await listScheduleExecutionLogsByUser(userId, limit);
  return rows.map(toLogDto);
}

export async function createDeviceSchedule(
  userId: string,
  input: {
    name: string;
    targetType: ScheduleTargetType;
    deviceId?: string | null | undefined;
    wledDeviceId?: string | null | undefined;
    roomId?: string | null | undefined;
    scheduleKind: ScheduleKind;
    singleAction: ScheduleAction;
    turnOnTime: string;
    turnOffTime?: string | null | undefined;
    daysOfWeek: readonly number[];
    runOnce?: boolean | undefined;
    timezone?: string | undefined;
    wledPayload?: ScheduleWledPayload | null | undefined;
    isEnabled?: boolean | undefined;
  },
): Promise<DeviceScheduleDto> {
  const targets = await validateScheduleTargetOwnership(userId, input.targetType, {
    deviceId: input.deviceId,
    wledDeviceId: input.wledDeviceId,
    roomId: input.roomId,
  });

  const turnOffTime = input.scheduleKind === 'on_off_window' ? (input.turnOffTime ?? null) : null;
  if (input.scheduleKind === 'on_off_window' && !turnOffTime) {
    throw new ValidationError('Jam mati wajib diisi untuk jadwal nyala & mati otomatis.');
  }

  const created = await insertDeviceSchedule({
    userId,
    name: input.name.trim(),
    targetType: input.targetType,
    deviceId: targets.deviceId,
    wledDeviceId: targets.wledDeviceId,
    roomId: targets.roomId,
    scheduleKind: input.scheduleKind,
    singleAction: input.singleAction,
    turnOnTime: input.turnOnTime,
    turnOffTime,
    daysOfWeek: Array.from(new Set(input.daysOfWeek)).sort((a, b) => a - b),
    runOnce: Boolean(input.runOnce),
    timezone: input.timezone?.trim() || 'Asia/Jakarta',
    wledPayload: input.targetType === 'wled' ? sanitizeWledPayload(input.wledPayload) : null,
    isEnabled: input.isEnabled ?? true,
  });

  await invalidateScheduleCaches(userId);
  realtimeBus.emitChange(userId, 'schedules');
  return toScheduleDto(created);
}

export async function updateDeviceSchedule(
  userId: string,
  scheduleId: string,
  patch: {
    name?: string | undefined;
    targetType?: ScheduleTargetType | undefined;
    deviceId?: string | null | undefined;
    wledDeviceId?: string | null | undefined;
    roomId?: string | null | undefined;
    scheduleKind?: ScheduleKind | undefined;
    singleAction?: ScheduleAction | undefined;
    turnOnTime?: string | undefined;
    turnOffTime?: string | null | undefined;
    daysOfWeek?: readonly number[] | undefined;
    runOnce?: boolean | undefined;
    timezone?: string | undefined;
    wledPayload?: ScheduleWledPayload | null | undefined;
    isEnabled?: boolean | undefined;
  },
): Promise<DeviceScheduleDto> {
  const existing = await findDeviceScheduleById(userId, scheduleId);
  if (!existing) throw new NotFoundError('Jadwal perangkat tidak ditemukan.');

  const nextTargetType = patch.targetType ?? toTargetType(existing.targetType);
  const nextKind = patch.scheduleKind ?? toScheduleKind(existing.scheduleKind);
  const nextOnTime = patch.turnOnTime ?? existing.turnOnTime;
  const nextOffTime =
    nextKind === 'on_off_window'
      ? patch.turnOffTime !== undefined
        ? patch.turnOffTime
        : existing.turnOffTime
      : null;

  if (nextKind === 'on_off_window') {
    if (!nextOffTime) {
      throw new ValidationError('Jam mati wajib diisi untuk jadwal nyala & mati otomatis.');
    }
    if (nextOffTime === nextOnTime) {
      throw new ValidationError('Jam mati tidak boleh sama dengan jam nyala.');
    }
  }

  const targets = await validateScheduleTargetOwnership(userId, nextTargetType, {
    deviceId: patch.deviceId !== undefined ? patch.deviceId : existing.deviceId,
    wledDeviceId: patch.wledDeviceId !== undefined ? patch.wledDeviceId : existing.wledDeviceId,
    roomId: patch.roomId !== undefined ? patch.roomId : existing.roomId,
  });

  const cleanPatch: Parameters<typeof updateDeviceScheduleRecord>[2] = {
    targetType: nextTargetType,
    deviceId: targets.deviceId,
    wledDeviceId: targets.wledDeviceId,
    roomId: targets.roomId,
    scheduleKind: nextKind,
    turnOnTime: nextOnTime,
    turnOffTime: nextOffTime,
  };
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim();
  if (patch.singleAction !== undefined) cleanPatch.singleAction = patch.singleAction;
  if (patch.daysOfWeek !== undefined) {
    cleanPatch.daysOfWeek = Array.from(new Set(patch.daysOfWeek)).sort((a, b) => a - b);
  }
  if (patch.runOnce !== undefined) cleanPatch.runOnce = patch.runOnce;
  if (patch.timezone !== undefined) cleanPatch.timezone = patch.timezone.trim() || 'Asia/Jakarta';
  if (patch.wledPayload !== undefined) {
    cleanPatch.wledPayload =
      nextTargetType === 'wled' ? sanitizeWledPayload(patch.wledPayload) : null;
  }
  if (patch.isEnabled !== undefined) cleanPatch.isEnabled = patch.isEnabled;

  // Reset kunci trigger jika jam jadwal diubah agar bisa berjalan di jam baru pada hari yang sama
  if (
    patch.turnOnTime !== undefined ||
    patch.turnOffTime !== undefined ||
    patch.isEnabled === true
  ) {
    cleanPatch.lastTriggeredOnKey = null;
    cleanPatch.lastTriggeredOffKey = null;
  }

  const updated = await updateDeviceScheduleRecord(userId, scheduleId, cleanPatch);
  if (!updated) throw new NotFoundError('Jadwal perangkat tidak ditemukan.');

  await invalidateScheduleCaches(userId);
  realtimeBus.emitChange(userId, 'schedules');
  return toScheduleDto(updated);
}

export async function deleteDeviceSchedule(userId: string, scheduleId: string): Promise<void> {
  const deleted = await deleteDeviceScheduleById(userId, scheduleId);
  if (!deleted) throw new NotFoundError('Jadwal perangkat tidak ditemukan.');
  await invalidateScheduleCaches(userId);
  realtimeBus.emitChange(userId, 'schedules');
}

export async function executeScheduleAction(
  userId: string,
  scheduleId: string,
  action: ScheduleAction,
  source: string,
  options?: { minuteKey?: string; disableAfter?: boolean },
): Promise<{ ok: boolean; message: string }> {
  const row = await findDeviceScheduleById(userId, scheduleId);
  if (!row) throw new NotFoundError('Jadwal perangkat tidak ditemukan.');
  const schedule = toScheduleDto(row);
  const isOn = action === 'on';

  let message: string;
  let status: 'success' | 'error' = 'success';

  try {
    if (schedule.targetType === 'device' && schedule.deviceId) {
      const updated = await updateDeviceRecord(userId, schedule.deviceId, { isOn });
      if (!updated) throw new Error('Perangkat switch target sudah dihapus.');
      realtimeBus.emitChange(userId, 'devices');
      message = `${updated.name} berhasil diubah menjadi ${isOn ? 'ON' : 'OFF'}`;
    } else if (schedule.targetType === 'wled' && schedule.wledDeviceId) {
      const wledPatch: Parameters<typeof updateWledDeviceRecord>[2] = { isOn };
      if (isOn && schedule.wledPayload) {
        if (schedule.wledPayload.colorHex) wledPatch.colorHex = schedule.wledPayload.colorHex;
        if (typeof schedule.wledPayload.brightness === 'number') {
          wledPatch.brightness = schedule.wledPayload.brightness;
        }
        if (schedule.wledPayload.effect) wledPatch.effect = schedule.wledPayload.effect;
        if (typeof schedule.wledPayload.speed === 'number') {
          wledPatch.speed = schedule.wledPayload.speed;
        }
        wledPatch.activePresetId = null;
      }
      const updated = await updateWledDeviceRecord(userId, schedule.wledDeviceId, wledPatch);
      if (!updated) throw new Error('Unit WLED target sudah dihapus.');
      realtimeBus.emitChange(userId, 'wled_devices');
      message = `${updated.name} berhasil diubah menjadi ${isOn ? 'ON' : 'OFF'}`;
    } else if (schedule.targetType === 'room' && schedule.roomId) {
      const allDevices = await listDevicesByUser(userId);
      const roomDevices = allDevices.filter((d) => d.roomId === schedule.roomId);
      if (roomDevices.length === 0) {
        message = 'Tidak ada perangkat switch di ruangan target.';
      } else {
        for (const d of roomDevices) {
          await updateDeviceRecord(userId, d.id, { isOn });
        }
        realtimeBus.emitChange(userId, 'devices');
        message = `${String(roomDevices.length)} perangkat di ruangan berhasil diubah menjadi ${isOn ? 'ON' : 'OFF'}`;
      }
    } else {
      throw new Error('Target jadwal tidak valid.');
    }
  } catch (err) {
    status = 'error';
    message = err instanceof Error ? err.message : 'Gagal mengeksekusi jadwal.';
  }

  const updatePatch: Parameters<typeof updateDeviceScheduleRecord>[2] = {
    lastExecutedAt: new Date(),
    lastStatus: status,
  };
  if (options?.minuteKey) {
    if (action === 'on') updatePatch.lastTriggeredOnKey = options.minuteKey;
    else updatePatch.lastTriggeredOffKey = options.minuteKey;
  }
  if (options?.disableAfter) {
    updatePatch.isEnabled = false;
  }

  await updateDeviceScheduleRecord(userId, scheduleId, updatePatch);
  await insertScheduleExecutionLog({
    userId,
    scheduleId,
    scheduleName: schedule.name,
    action,
    status,
    source,
    message,
  });

  await invalidateScheduleCaches(userId);
  realtimeBus.emitChange(userId, 'schedules');

  return { ok: status === 'success', message };
}

export async function touchWorkerHeartbeat(mode: 'bullmq-redis' | 'local-ticker'): Promise<void> {
  await cacheService.setJson(
    WORKER_HEARTBEAT_CACHE_KEY,
    { mode, lastHeartbeatAt: new Date().toISOString() },
    45,
  );
}

export async function getWorkerStatus(): Promise<ScheduleWorkerStatusDto> {
  const hb = await cacheService.getJson<{ mode?: string; lastHeartbeatAt?: string }>(
    WORKER_HEARTBEAT_CACHE_KEY,
  );
  const redisActive = cacheService.isRedisActive();

  if (!hb?.lastHeartbeatAt) {
    return {
      online: false,
      mode: 'offline',
      redisActive,
      lastHeartbeatAt: null,
    };
  }

  const ageMs = Date.now() - new Date(hb.lastHeartbeatAt).getTime();
  const online = ageMs >= 0 && ageMs <= 45_000;
  return {
    online,
    mode: online ? (hb.mode === 'bullmq-redis' ? 'bullmq-redis' : 'local-ticker') : 'offline',
    redisActive,
    lastHeartbeatAt: hb.lastHeartbeatAt,
  };
}

export async function runDueSchedulesCycle(
  source: 'worker-bullmq' | 'worker-local',
): Promise<{ checked: number; executed: number }> {
  const mode = source === 'worker-bullmq' && serverEnv.REDIS_URL ? 'bullmq-redis' : 'local-ticker';
  await touchWorkerHeartbeat(mode);

  const schedules = await listAllActiveSchedulesCached();
  const now = new Date();
  let executed = 0;

  for (const schedule of schedules) {
    const dueTriggers = evaluateDueActionsForSchedule(schedule, now);
    for (const trigger of dueTriggers) {
      const lockKey = `smart-home:sched:lock:${schedule.id}:${trigger.action}:${trigger.minuteKey}`;
      const locked = await cacheService.acquireLock(lockKey, 90);
      if (!locked) continue;

      try {
        await executeScheduleAction(schedule.userId, schedule.id, trigger.action, source, {
          minuteKey: trigger.minuteKey,
          disableAfter: trigger.shouldDisableAfter,
        });
        executed += 1;
      } catch (err) {
        logger.error(
          { scheduleId: schedule.id, action: trigger.action, err: String(err) },
          'Failed executing scheduled device action',
        );
      }
    }
  }

  return { checked: schedules.length, executed };
}
