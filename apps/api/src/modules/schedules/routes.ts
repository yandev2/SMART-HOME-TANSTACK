import { Hono } from 'hono';
import { createScheduleSchema, testScheduleSchema, updateScheduleSchema } from '@repo/contracts';
import {
  createDeviceSchedule,
  deleteDeviceSchedule,
  executeScheduleAction,
  getWorkerStatus,
  listDeviceSchedules,
  listScheduleLogs,
  updateDeviceSchedule,
} from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const schedulesRoutes = new Hono<AppEnv>();
schedulesRoutes.use('*', requireAuth);

schedulesRoutes.get('/', async (c) => {
  const userId = c.get('user').id;
  const [items, logs, workerStatus] = await Promise.all([
    listDeviceSchedules(userId),
    listScheduleLogs(userId, 25),
    getWorkerStatus(),
  ]);
  return c.json({ items, logs, workerStatus });
});

schedulesRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = createScheduleSchema.parse(body);
  const item = await createDeviceSchedule(c.get('user').id, input);
  return c.json({ item }, 201);
});

schedulesRoutes.patch('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = updateScheduleSchema.parse(body);
  const item = await updateDeviceSchedule(c.get('user').id, id, input);
  return c.json({ item });
});

schedulesRoutes.delete('/:id', async (c) => {
  const id = requireUuidParam(c, 'id');
  await deleteDeviceSchedule(c.get('user').id, id);
  return c.json({ ok: true });
});

schedulesRoutes.post('/:id/test', async (c) => {
  const id = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = testScheduleSchema.parse(body ?? {});
  const result = await executeScheduleAction(c.get('user').id, id, input.action, 'manual_test');
  return c.json(result);
});
