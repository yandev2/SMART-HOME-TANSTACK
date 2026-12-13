import { Hono } from 'hono';
import { createControllerSchema, updateControllerSchema } from '@repo/contracts';
import {
  createController,
  deleteController,
  listControllers,
  regenerateControllerToken,
  renameController,
} from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const controllersRoutes = new Hono<AppEnv>();
controllersRoutes.use('*', requireAuth);

controllersRoutes.get('/', async (c) => {
  const items = await listControllers(c.get('user').id);
  return c.json({ items });
});

controllersRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createControllerSchema.parse(body);
  const item = await createController(c.get('user').id, input.name);
  return c.json({ item }, 201);
});

controllersRoutes.patch('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateControllerSchema.parse(body);
  const item = await renameController(c.get('user').id, id, input.name);
  return c.json({ item });
});

controllersRoutes.post('/:id/regenerate-token', async (c) => {
  const id = requireUuidParam(c, 'id');
  const item = await regenerateControllerToken(c.get('user').id, id);
  return c.json({ item });
});

controllersRoutes.delete('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteController(c.get('user').id, id);
  return c.json({ ok: true });
});
