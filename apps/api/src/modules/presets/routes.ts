import { Hono } from 'hono';
import { createPresetSchema, updatePresetSchema } from '@repo/contracts';
import {
  createPreset,
  deletePreset,
  executePresetActivation,
  listPresets,
  updatePreset,
} from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const presetsRoutes = new Hono<AppEnv>();
presetsRoutes.use('*', requireAuth);

presetsRoutes.get('/', async (c) => {
  const items = await listPresets(c.get('user').id);
  return c.json({ items });
});

presetsRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createPresetSchema.parse(body);
  const item = await createPreset(c.get('user').id, input);
  return c.json({ item }, 201);
});

presetsRoutes.patch('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updatePresetSchema.parse(body);
  const item = await updatePreset(c.get('user').id, id, input);
  return c.json({ item });
});

presetsRoutes.post('/:id/activate', async (c) => {
  const id = requireUuidParam(c, 'id');
  const result = await executePresetActivation(c.get('user').id, id);
  return c.json(result);
});

presetsRoutes.delete('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deletePreset(c.get('user').id, id);
  return c.json({ ok: true });
});
