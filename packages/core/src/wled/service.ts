import { randomBytes } from 'node:crypto';
import {
  clampWledByte,
  isValidWledEffect,
  sanitizeHexColor,
  type WledDeviceDto,
  type WledEffect,
  type WledPresetDto,
} from '@repo/contracts';
import { NotFoundError } from '../common/errors.js';
import { realtimeBus } from '../realtime/event-bus.js';
import { findRoomById } from '../rooms/dal.js';
import {
  deleteWledDeviceById,
  deleteWledPresetById,
  findWledDeviceById,
  findWledPresetById,
  insertWledDevice,
  insertWledPreset,
  listWledDevicesByUser,
  listWledPresetsByUser,
  updateWledDeviceRecord,
  updateWledPresetRecord,
} from './dal.js';

async function assertWledDeviceOwnership(
  userId: string,
  refs: { roomId?: string | null | undefined; activePresetId?: string | null | undefined },
): Promise<void> {
  if (refs.roomId) {
    const room = await findRoomById(userId, refs.roomId);
    if (!room) throw new NotFoundError('Ruangan tidak ditemukan.');
  }
  if (refs.activePresetId) {
    const preset = await findWledPresetById(userId, refs.activePresetId);
    if (!preset) throw new NotFoundError('Preset WLED tidak ditemukan.');
  }
}

async function assertWledPresetOwnership(
  userId: string,
  wledDeviceId?: string | null | undefined,
): Promise<void> {
  if (wledDeviceId) {
    const dev = await findWledDeviceById(userId, wledDeviceId);
    if (!dev) throw new NotFoundError('Perangkat WLED tidak ditemukan.');
  }
}

function toDeviceDto(
  row: Awaited<ReturnType<typeof listWledDevicesByUser>>[number],
): WledDeviceDto {
  const effect: WledEffect = isValidWledEffect(row.effect) ? row.effect : 'solid';
  return {
    id: row.id,
    userId: row.userId,
    roomId: row.roomId,
    name: row.name,
    aliases: row.aliases,
    apiToken: row.apiToken,
    gpioPin: row.gpioPin,
    ledCount: row.ledCount,
    isOn: row.isOn,
    brightness: row.brightness,
    colorHex: row.colorHex,
    effect,
    speed: row.speed,
    smoothness: row.smoothness,
    activePresetId: row.activePresetId,
    lastSeen: row.lastSeen ? row.lastSeen.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPresetDto(
  row: Awaited<ReturnType<typeof listWledPresetsByUser>>[number],
): WledPresetDto {
  const effect: WledEffect = isValidWledEffect(row.effect) ? row.effect : 'solid';
  return {
    id: row.id,
    userId: row.userId,
    wledDeviceId: row.wledDeviceId,
    name: row.name,
    keywords: row.keywords,
    isOn: row.isOn,
    colorHex: row.colorHex,
    brightness: row.brightness,
    effect,
    speed: row.speed,
    smoothness: row.smoothness,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listWledDevices(userId: string): Promise<WledDeviceDto[]> {
  const rows = await listWledDevicesByUser(userId);
  return rows.map(toDeviceDto);
}

export async function createWledDevice(
  userId: string,
  input: {
    name: string;
    roomId?: string | null | undefined;
    aliases?: string | undefined;
    gpioPin?: number | undefined;
    ledCount?: number | undefined;
  },
): Promise<WledDeviceDto> {
  const apiToken = randomBytes(24).toString('hex');
  await assertWledDeviceOwnership(userId, { roomId: input.roomId });
  const created = await insertWledDevice({
    userId,
    roomId: input.roomId ?? null,
    name: input.name.trim(),
    aliases: (input.aliases ?? '').trim(),
    apiToken,
    gpioPin: input.gpioPin ?? 2,
    ledCount: clampWledByte(input.ledCount, 1, 300, 60),
  });
  realtimeBus.emitChange(userId, 'wled_devices');
  return toDeviceDto(created);
}

export async function updateWledDevice(
  userId: string,
  wledId: string,
  patch: {
    name?: string | undefined;
    roomId?: string | null | undefined;
    aliases?: string | undefined;
    gpioPin?: number | undefined;
    ledCount?: number | undefined;
    isOn?: boolean | undefined;
    brightness?: number | undefined;
    colorHex?: string | undefined;
    effect?: WledEffect | undefined;
    speed?: number | undefined;
    smoothness?: number | undefined;
    activePresetId?: string | null | undefined;
  },
): Promise<WledDeviceDto> {
  await assertWledDeviceOwnership(userId, {
    roomId: patch.roomId,
    activePresetId: patch.activePresetId,
  });
  const cleanPatch: Parameters<typeof updateWledDeviceRecord>[2] = {};
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim();
  if (patch.roomId !== undefined) cleanPatch.roomId = patch.roomId;
  if (patch.aliases !== undefined) cleanPatch.aliases = patch.aliases.trim();
  if (patch.gpioPin !== undefined) cleanPatch.gpioPin = patch.gpioPin;
  if (patch.ledCount !== undefined) {
    cleanPatch.ledCount = clampWledByte(patch.ledCount, 1, 300, 60);
  }
  if (patch.isOn !== undefined) cleanPatch.isOn = patch.isOn;
  if (patch.brightness !== undefined) {
    cleanPatch.brightness = clampWledByte(patch.brightness, 1, 255, 180);
  }
  if (patch.colorHex !== undefined) cleanPatch.colorHex = sanitizeHexColor(patch.colorHex);
  if (patch.effect !== undefined && isValidWledEffect(patch.effect)) {
    cleanPatch.effect = patch.effect;
  }
  if (patch.speed !== undefined) cleanPatch.speed = clampWledByte(patch.speed, 0, 255, 128);
  if (patch.smoothness !== undefined) {
    cleanPatch.smoothness = clampWledByte(patch.smoothness, 0, 255, 160);
  }
  if (patch.activePresetId !== undefined) cleanPatch.activePresetId = patch.activePresetId;

  const updated = await updateWledDeviceRecord(userId, wledId, cleanPatch);
  if (!updated) throw new NotFoundError('Perangkat WLED tidak ditemukan.');
  realtimeBus.emitChange(userId, 'wled_devices');
  return toDeviceDto(updated);
}

export async function regenerateWledToken(userId: string, wledId: string): Promise<WledDeviceDto> {
  const apiToken = randomBytes(24).toString('hex');
  const updated = await updateWledDeviceRecord(userId, wledId, { apiToken });
  if (!updated) throw new NotFoundError('Perangkat WLED tidak ditemukan.');
  realtimeBus.emitChange(userId, 'wled_devices');
  return toDeviceDto(updated);
}

export async function deleteWledDevice(userId: string, wledId: string): Promise<void> {
  const deleted = await deleteWledDeviceById(userId, wledId);
  if (!deleted) throw new NotFoundError('Perangkat WLED tidak ditemukan.');
  realtimeBus.emitChange(userId, 'wled_devices');
}

export async function listWledPresets(userId: string): Promise<WledPresetDto[]> {
  const rows = await listWledPresetsByUser(userId);
  return rows.map(toPresetDto);
}

export async function createWledPreset(
  userId: string,
  input: {
    wledDeviceId?: string | null | undefined;
    name: string;
    keywords?: string | undefined;
    isOn?: boolean | undefined;
    colorHex?: string | undefined;
    brightness?: number | undefined;
    effect?: WledEffect | undefined;
    speed?: number | undefined;
    smoothness?: number | undefined;
  },
): Promise<WledPresetDto> {
  await assertWledPresetOwnership(userId, input.wledDeviceId);
  const created = await insertWledPreset({
    userId,
    wledDeviceId: input.wledDeviceId ?? null,
    name: input.name.trim(),
    keywords: (input.keywords ?? '').trim(),
    isOn: input.isOn ?? true,
    colorHex: sanitizeHexColor(input.colorHex, '#A855F7'),
    brightness: clampWledByte(input.brightness, 1, 255, 180),
    effect: input.effect && isValidWledEffect(input.effect) ? input.effect : 'solid',
    speed: clampWledByte(input.speed, 0, 255, 128),
    smoothness: clampWledByte(input.smoothness, 0, 255, 160),
  });
  realtimeBus.emitChange(userId, 'wled_presets');
  return toPresetDto(created);
}

export async function updateWledPreset(
  userId: string,
  presetId: string,
  patch: {
    wledDeviceId?: string | null | undefined;
    name?: string | undefined;
    keywords?: string | undefined;
    isOn?: boolean | undefined;
    colorHex?: string | undefined;
    brightness?: number | undefined;
    effect?: WledEffect | undefined;
    speed?: number | undefined;
    smoothness?: number | undefined;
  },
): Promise<WledPresetDto> {
  await assertWledPresetOwnership(userId, patch.wledDeviceId);
  const cleanPatch: Parameters<typeof updateWledPresetRecord>[2] = {};
  if (patch.wledDeviceId !== undefined) cleanPatch.wledDeviceId = patch.wledDeviceId;
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim();
  if (patch.keywords !== undefined) cleanPatch.keywords = patch.keywords.trim();
  if (patch.isOn !== undefined) cleanPatch.isOn = patch.isOn;
  if (patch.colorHex !== undefined) cleanPatch.colorHex = sanitizeHexColor(patch.colorHex);
  if (patch.brightness !== undefined) {
    cleanPatch.brightness = clampWledByte(patch.brightness, 1, 255, 180);
  }
  if (patch.effect !== undefined && isValidWledEffect(patch.effect)) {
    cleanPatch.effect = patch.effect;
  }
  if (patch.speed !== undefined) cleanPatch.speed = clampWledByte(patch.speed, 0, 255, 128);
  if (patch.smoothness !== undefined) {
    cleanPatch.smoothness = clampWledByte(patch.smoothness, 0, 255, 160);
  }

  const updated = await updateWledPresetRecord(userId, presetId, cleanPatch);
  if (!updated) throw new NotFoundError('Preset WLED tidak ditemukan.');
  realtimeBus.emitChange(userId, 'wled_presets');
  return toPresetDto(updated);
}

export async function deleteWledPreset(userId: string, presetId: string): Promise<void> {
  const deleted = await deleteWledPresetById(userId, presetId);
  if (!deleted) throw new NotFoundError('Preset WLED tidak ditemukan.');
  realtimeBus.emitChange(userId, 'wled_presets');
}

export async function activateWledPreset(
  userId: string,
  presetId: string,
  targetDeviceId?: string,
): Promise<{ preset: WledPresetDto; updatedDevices: WledDeviceDto[] }> {
  const presetRow = await findWledPresetById(userId, presetId);
  if (!presetRow) throw new NotFoundError('Preset WLED tidak ditemukan.');
  const preset = toPresetDto(presetRow);

  const allDevices = await listWledDevicesByUser(userId);
  if (targetDeviceId && !allDevices.some((d) => d.id === targetDeviceId)) {
    throw new NotFoundError('Perangkat WLED target tidak ditemukan.');
  }
  const resolvedIds = targetDeviceId
    ? allDevices.filter((d) => d.id === targetDeviceId).map((d) => d.id)
    : preset.wledDeviceId
      ? allDevices.filter((d) => d.id === preset.wledDeviceId).map((d) => d.id)
      : allDevices.map((d) => d.id);

  const updatedDevices: WledDeviceDto[] = [];
  for (const id of resolvedIds) {
    const updated = await updateWledDeviceRecord(userId, id, {
      isOn: preset.isOn,
      colorHex: preset.colorHex,
      brightness: preset.brightness,
      effect: preset.effect,
      speed: preset.speed,
      smoothness: preset.smoothness,
      activePresetId: preset.id,
    });
    if (updated) updatedDevices.push(toDeviceDto(updated));
  }

  realtimeBus.emitChange(userId, 'wled_devices');
  return { preset, updatedDevices };
}
