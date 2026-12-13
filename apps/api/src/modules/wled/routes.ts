import { Hono } from 'hono';
import { z } from 'zod';
import {
  createWledDeviceSchema,
  createWledPresetSchema,
  updateWledDeviceSchema,
  updateWledPresetSchema,
} from '@repo/contracts';
import {
  activateWledPreset,
  createWledDevice,
  createWledPreset,
  deleteWledDevice,
  deleteWledPreset,
  listWledDevices,
  listWledPresets,
  regenerateWledToken,
  updateWledDevice,
  updateWledPreset,
} from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

const activateWledPresetBodySchema = z.object({
  wledDeviceId: z.string().uuid().optional(),
});

export const wledRoutes = new Hono<AppEnv>();
wledRoutes.use('*', requireAuth);

wledRoutes.get('/devices', async (c) => {
  const items = await listWledDevices(c.get('user').id);
  return c.json({ items });
});

wledRoutes.post('/devices', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createWledDeviceSchema.parse(body);
  const item = await createWledDevice(c.get('user').id, input);
  return c.json({ item }, 201);
});

wledRoutes.patch('/devices/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateWledDeviceSchema.parse(body);
  const item = await updateWledDevice(c.get('user').id, id, input);
  return c.json({ item });
});

wledRoutes.post('/devices/:id/regenerate-token', async (c) => {
  const id = requireUuidParam(c, 'id');
  const item = await regenerateWledToken(c.get('user').id, id);
  return c.json({ item });
});

wledRoutes.delete('/devices/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteWledDevice(c.get('user').id, id);
  return c.json({ ok: true });
});

wledRoutes.get('/presets', async (c) => {
  const items = await listWledPresets(c.get('user').id);
  return c.json({ items });
});

wledRoutes.post('/presets', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createWledPresetSchema.parse(body);
  const item = await createWledPreset(c.get('user').id, input);
  return c.json({ item }, 201);
});

wledRoutes.patch('/presets/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateWledPresetSchema.parse(body);
  const item = await updateWledPreset(c.get('user').id, id, input);
  return c.json({ item });
});

wledRoutes.post('/presets/:id/activate', async (c) => {
  const id = requireUuidParam(c, 'id');
  const rawBody = await c.req.json().catch(() => null);
  const parsedBody = activateWledPresetBodySchema.parse(rawBody ?? {});
  const result = await activateWledPreset(c.get('user').id, id, parsedBody.wledDeviceId);
  return c.json(result);
});

wledRoutes.delete('/presets/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteWledPreset(c.get('user').id, id);
  return c.json({ ok: true });
});
