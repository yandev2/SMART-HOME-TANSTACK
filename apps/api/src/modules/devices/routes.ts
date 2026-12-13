import { Hono } from 'hono';
import { createDeviceSchema, updateDeviceSchema } from '@repo/contracts';
import { createDevice, deleteDevice, listDevices, updateDevice } from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const devicesRoutes = new Hono<AppEnv>();
devicesRoutes.use('*', requireAuth);

devicesRoutes.get('/', async (c) => {
  const items = await listDevices(c.get('user').id);
  return c.json({ items });
});

devicesRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createDeviceSchema.parse(body);
  const item = await createDevice(c.get('user').id, input);
  return c.json({ item }, 201);
});

devicesRoutes.patch('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateDeviceSchema.parse(body);
  const item = await updateDevice(c.get('user').id, id, input);
  return c.json({ item });
});

devicesRoutes.delete('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteDevice(c.get('user').id, id);
  return c.json({ ok: true });
});
