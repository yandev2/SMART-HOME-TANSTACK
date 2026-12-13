import { Hono } from 'hono';
import { createRoomSchema, updateRoomSchema } from '@repo/contracts';
import { createRoom, deleteRoom, listRooms, renameRoom } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const roomsRoutes = new Hono<AppEnv>();
roomsRoutes.use('*', requireAuth);

roomsRoutes.get('/', async (c) => {
  const items = await listRooms(c.get('user').id);
  return c.json({ items });
});

roomsRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createRoomSchema.parse(body);
  const item = await createRoom(c.get('user').id, input.name);
  return c.json({ item }, 201);
});

roomsRoutes.patch('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateRoomSchema.parse(body);
  const item = await renameRoom(c.get('user').id, id, input.name);
  return c.json({ item });
});

roomsRoutes.delete('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteRoom(c.get('user').id, id);
  return c.json({ ok: true });
});
