import { randomBytes } from 'node:crypto';
import type { ControllerDto } from '@repo/contracts';
import { NotFoundError } from '../common/errors.js';
import { realtimeBus } from '../realtime/event-bus.js';
import {
  deleteControllerById,
  insertController,
  listControllersByUser,
  updateControllerRecord,
} from './dal.js';

function toDto(row: Awaited<ReturnType<typeof listControllersByUser>>[number]): ControllerDto {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    apiToken: row.apiToken,
    lastSeen: row.lastSeen ? row.lastSeen.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listControllers(userId: string): Promise<ControllerDto[]> {
  const rows = await listControllersByUser(userId);
  return rows.map(toDto);
}

export async function createController(userId: string, name: string): Promise<ControllerDto> {
  const apiToken = randomBytes(24).toString('hex');
  const created = await insertController(userId, name.trim(), apiToken);
  realtimeBus.emitChange(userId, 'controllers');
  return toDto(created);
}

export async function renameController(
  userId: string,
  controllerId: string,
  name: string,
): Promise<ControllerDto> {
  const updated = await updateControllerRecord(userId, controllerId, { name: name.trim() });
  if (!updated) throw new NotFoundError('NodeMCU controller tidak ditemukan.');
  realtimeBus.emitChange(userId, 'controllers');
  return toDto(updated);
}

export async function regenerateControllerToken(
  userId: string,
  controllerId: string,
): Promise<ControllerDto> {
  const apiToken = randomBytes(24).toString('hex');
  const updated = await updateControllerRecord(userId, controllerId, { apiToken });
  if (!updated) throw new NotFoundError('NodeMCU controller tidak ditemukan.');
  realtimeBus.emitChange(userId, 'controllers');
  return toDto(updated);
}

export async function deleteController(userId: string, controllerId: string): Promise<void> {
  const deleted = await deleteControllerById(userId, controllerId);
  if (!deleted) throw new NotFoundError('NodeMCU controller tidak ditemukan.');
  realtimeBus.emitChange(userId, 'controllers');
}
