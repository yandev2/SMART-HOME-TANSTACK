import type { RoomDto } from '@repo/contracts';
import { NotFoundError } from '../common/errors.js';
import { realtimeBus } from '../realtime/event-bus.js';
import { deleteRoomById, insertRoom, listRoomsByUser, updateRoomName } from './dal.js';

function toDto(row: Awaited<ReturnType<typeof listRoomsByUser>>[number]): RoomDto {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listRooms(userId: string): Promise<RoomDto[]> {
  const rows = await listRoomsByUser(userId);
  return rows.map(toDto);
}

export async function createRoom(userId: string, name: string): Promise<RoomDto> {
  const created = await insertRoom(userId, name.trim());
  realtimeBus.emitChange(userId, 'rooms');
  return toDto(created);
}

export async function renameRoom(userId: string, roomId: string, name: string): Promise<RoomDto> {
  const updated = await updateRoomName(userId, roomId, name.trim());
  if (!updated) throw new NotFoundError('Ruangan tidak ditemukan.');
  realtimeBus.emitChange(userId, 'rooms');
  return toDto(updated);
}

export async function deleteRoom(userId: string, roomId: string): Promise<void> {
  const deleted = await deleteRoomById(userId, roomId);
  if (!deleted) throw new NotFoundError('Ruangan tidak ditemukan.');
  realtimeBus.emitChange(userId, 'rooms');
}
