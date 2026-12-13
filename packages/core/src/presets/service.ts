import type { ActionLogDto, DeviceDto, PresetDto } from '@repo/contracts';
import { getDb } from '@repo/db';
import { NotFoundError } from '../common/errors.js';
import { listDevicesByUser, updateDevicesStateByIds } from '../devices/dal.js';
import { realtimeBus } from '../realtime/event-bus.js';
import { findRoomById } from '../rooms/dal.js';
import {
  deletePresetById,
  findPresetById,
  insertPreset,
  listPresetsByUser,
  updatePresetRecord,
} from './dal.js';

function toDto(row: Awaited<ReturnType<typeof listPresetsByUser>>[number]): PresetDto {
  return {
    id: row.id,
    userId: row.userId,
    roomId: row.roomId,
    name: row.name,
    keywords: row.keywords,
    deviceIds: row.deviceIds,
    turnOffOthers: row.turnOffOthers,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function computePresetTargets(preset: PresetDto, devices: readonly DeviceDto[]) {
  const targetIdSet = new Set(preset.deviceIds);
  const scopeDevices = preset.roomId
    ? devices.filter((d) => d.roomId === preset.roomId)
    : [...devices];

  const targetsOn = scopeDevices.filter((d) => targetIdSet.has(d.id));
  const targetsOff = preset.turnOffOthers ? scopeDevices.filter((d) => !targetIdSet.has(d.id)) : [];

  return { targetsOn, targetsOff };
}

async function assertPresetOwnership(
  userId: string,
  refs: { roomId?: string | null | undefined; deviceIds?: readonly string[] | undefined },
): Promise<string[]> {
  if (refs.roomId) {
    const room = await findRoomById(userId, refs.roomId);
    if (!room) throw new NotFoundError('Ruangan tidak ditemukan.');
  }
  const uniqueIds = Array.from(new Set(refs.deviceIds ?? []));
  if (uniqueIds.length > 0) {
    const ownedDevices = await listDevicesByUser(userId);
    const ownedSet = new Set(ownedDevices.map((d) => d.id));
    if (uniqueIds.some((id) => !ownedSet.has(id))) {
      throw new NotFoundError('Sebagian perangkat tidak ditemukan di akun Anda.');
    }
  }
  return uniqueIds;
}

export async function listPresets(userId: string): Promise<PresetDto[]> {
  const rows = await listPresetsByUser(userId);
  return rows.map(toDto);
}

export async function createPreset(
  userId: string,
  input: {
    name: string;
    roomId?: string | null | undefined;
    keywords?: string | undefined;
    deviceIds?: readonly string[] | undefined;
    turnOffOthers?: boolean | undefined;
  },
): Promise<PresetDto> {
  const ownedDeviceIds = await assertPresetOwnership(userId, {
    roomId: input.roomId,
    deviceIds: input.deviceIds,
  });
  const created = await insertPreset({
    userId,
    name: input.name.trim(),
    roomId: input.roomId ?? null,
    keywords: (input.keywords ?? '').trim(),
    deviceIds: ownedDeviceIds,
    turnOffOthers: input.turnOffOthers ?? true,
  });
  realtimeBus.emitChange(userId, 'presets');
  return toDto(created);
}

export async function updatePreset(
  userId: string,
  presetId: string,
  input: {
    name: string;
    roomId?: string | null | undefined;
    keywords?: string | undefined;
    deviceIds?: readonly string[] | undefined;
    turnOffOthers?: boolean | undefined;
  },
): Promise<PresetDto> {
  const ownedDeviceIds = await assertPresetOwnership(userId, {
    roomId: input.roomId,
    deviceIds: input.deviceIds,
  });
  const updated = await updatePresetRecord(userId, presetId, {
    name: input.name.trim(),
    roomId: input.roomId ?? null,
    keywords: (input.keywords ?? '').trim(),
    deviceIds: ownedDeviceIds,
    turnOffOthers: input.turnOffOthers ?? true,
  });
  if (!updated) throw new NotFoundError('Preset tidak ditemukan.');
  realtimeBus.emitChange(userId, 'presets');
  return toDto(updated);
}

export async function deletePreset(userId: string, presetId: string): Promise<void> {
  const deleted = await deletePresetById(userId, presetId);
  if (!deleted) throw new NotFoundError('Preset tidak ditemukan.');
  realtimeBus.emitChange(userId, 'presets');
}

export async function executePresetActivation(
  userId: string,
  presetId: string,
): Promise<{ preset: PresetDto; actions: ActionLogDto[] }> {
  const row = await findPresetById(userId, presetId);
  if (!row) throw new NotFoundError('Mode kombinasi / preset tidak ditemukan.');
  const preset = toDto(row);

  const deviceRows = await listDevicesByUser(userId);
  const devices: DeviceDto[] = deviceRows.map((d) => ({
    id: d.id,
    userId: d.userId,
    roomId: d.roomId,
    controllerId: d.controllerId,
    name: d.name,
    aliases: d.aliases,
    gpioPin: d.gpioPin,
    activeLow: d.activeLow,
    isOn: d.isOn,
    updatedAt: d.updatedAt.toISOString(),
  }));

  const { targetsOn, targetsOff } = computePresetTargets(preset, devices);
  const onIds = targetsOn.map((d) => d.id);
  const offIds = targetsOff.map((d) => d.id);

  await getDb().transaction(async (tx) => {
    if (onIds.length > 0) {
      await updateDevicesStateByIds(userId, onIds, true, tx);
    }
    if (offIds.length > 0) {
      await updateDevicesStateByIds(userId, offIds, false, tx);
    }
  });

  realtimeBus.emitChange(userId, 'devices');

  const actions: ActionLogDto[] = [
    ...targetsOn.map((d) => ({
      device_id: d.id,
      device_name: d.name,
      is_on: true,
      kind: 'switch' as const,
      preset_name: preset.name,
    })),
    ...targetsOff.map((d) => ({
      device_id: d.id,
      device_name: d.name,
      is_on: false,
      kind: 'switch' as const,
      preset_name: preset.name,
    })),
  ];

  return { preset, actions };
}
