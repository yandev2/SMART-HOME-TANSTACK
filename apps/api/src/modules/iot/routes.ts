import { Hono, type Context } from 'hono';
import {
  parseOfflinePowerUpdate,
  parsePinUpdates,
  syncRelayController,
  syncWledController,
} from '@repo/core';
import { rateLimit } from '../../middleware/rate-limit.js';

export const iotRoutes = new Hono();

iotRoutes.use('*', rateLimit({ max: 600, windowMs: 60_000, prefix: 'rl-iot' }));

async function handleRelaySync(c: Context) {
  const token = c.req.header('x-device-token')?.trim() || c.req.query('token')?.trim() || '';
  if (!token) {
    return c.json({ ok: false, error: 'Missing x-device-token header' }, 401);
  }
  const rawBody = c.req.method === 'POST' ? await c.req.text() : '';
  const updates = parsePinUpdates(rawBody);
  const payload = await syncRelayController(token, updates);
  return c.json(payload);
}

iotRoutes.get('/sync', handleRelaySync);
iotRoutes.post('/sync', handleRelaySync);

async function handleLedSync(c: Context) {
  const token = c.req.header('x-device-token')?.trim() || c.req.query('token')?.trim() || '';
  if (!token) {
    return c.json({ ok: false, error: 'Missing x-device-token header' }, 401);
  }
  const rawBody = c.req.method === 'POST' ? await c.req.text() : '';
  const offlineOn = parseOfflinePowerUpdate(rawBody);
  const payload = await syncWledController(token, offlineOn);
  c.header('Cache-Control', 'no-store');
  return c.json(payload);
}

iotRoutes.get('/led-sync', handleLedSync);
iotRoutes.post('/led-sync', handleLedSync);
