import type { DeviceDto } from '@repo/contracts';
import { NotFoundError } from '../common/errors.js';
import { findControllerById } from '../controllers/dal.js';
import { realtimeBus } from '../realtime/event-bus.js';
import { findRoomById } from '../rooms/dal.js';
import { deleteDeviceById, insertDevice, listDevicesByUser, updateDeviceRecord } from './dal.js';

async function assertDeviceForeignOwnership(
  userId: string,
  refs: { roomId?: string | null | undefined; controllerId?: string | null | undefined },
): Promise<void> {
  if (refs.roomId) {
    const room = await findRoomById(userId, refs.roomId);
    if (!room) throw new NotFoundError('Ruangan tidak ditemukan.');
  }
  if (refs.controllerId) {
    const controller = await findControllerById(userId, refs.controllerId);
    if (!controller) throw new NotFoundError('NodeMCU controller tidak ditemukan.');
  }
}

function toDto(row: Awaited<ReturnType<typeof listDevicesByUser>>[number]): DeviceDto {
  return {
    id: row.id,
    userId: row.userId,
    roomId: row.roomId,
    controllerId: row.controllerId,
    name: row.name,
    aliases: row.aliases,
    gpioPin: row.gpioPin,
    activeLow: row.activeLow,
    isOn: row.isOn,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDevices(userId: string): Promise<DeviceDto[]> {
  const rows = await listDevicesByUser(userId);
  return rows.map(toDto);
}

export async function createDevice(
  userId: string,
  input: {
    name: string;
    roomId?: string | null | undefined;
    controllerId?: string | null | undefined;
    aliases?: string | undefined;
    gpioPin?: number | undefined;
    activeLow?: boolean | undefined;
    isOn?: boolean | undefined;
  },
): Promise<DeviceDto> {
  await assertDeviceForeignOwnership(userId, {
    roomId: input.roomId,
    controllerId: input.controllerId,
  });

  const created = await insertDevice({
    userId,
    name: input.name.trim(),
    roomId: input.roomId ?? null,
    controllerId: input.controllerId ?? null,
    aliases: (input.aliases ?? '').trim(),
    gpioPin: input.gpioPin ?? 5,
    activeLow: input.activeLow ?? true,
    isOn: input.isOn ?? false,
  });
  realtimeBus.emitChange(userId, 'devices');
  return toDto(created);
}

export async function updateDevice(
  userId: string,
  deviceId: string,
  patch: {
    name?: string | undefined;
    roomId?: string | null | undefined;
    controllerId?: string | null | undefined;
    aliases?: string | undefined;
    gpioPin?: number | undefined;
    activeLow?: boolean | undefined;
    isOn?: boolean | undefined;
  },
): Promise<DeviceDto> {
  await assertDeviceForeignOwnership(userId, {
    roomId: patch.roomId,
    controllerId: patch.controllerId,
  });

  const cleanPatch: Parameters<typeof updateDeviceRecord>[2] = {};
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim();
  if (patch.roomId !== undefined) cleanPatch.roomId = patch.roomId;
  if (patch.controllerId !== undefined) cleanPatch.controllerId = patch.controllerId;
  if (patch.aliases !== undefined) cleanPatch.aliases = patch.aliases.trim();
  if (patch.gpioPin !== undefined) cleanPatch.gpioPin = patch.gpioPin;
  if (patch.activeLow !== undefined) cleanPatch.activeLow = patch.activeLow;
  if (patch.isOn !== undefined) cleanPatch.isOn = patch.isOn;

  const updated = await updateDeviceRecord(userId, deviceId, cleanPatch);
  if (!updated) throw new NotFoundError('Perangkat tidak ditemukan.');
  realtimeBus.emitChange(userId, 'devices');
  return toDto(updated);
}

export async function deleteDevice(userId: string, deviceId: string): Promise<void> {
  const deleted = await deleteDeviceById(userId, deviceId);
  if (!deleted) throw new NotFoundError('Perangkat tidak ditemukan.');
  realtimeBus.emitChange(userId, 'devices');
}
