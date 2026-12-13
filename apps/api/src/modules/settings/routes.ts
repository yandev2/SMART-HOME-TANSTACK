import { Hono } from 'hono';
import {
  addApiKeySchema,
  patchApiKeySchema,
  updateAssistantProfileSchema,
  updateThemeSettingsSchema,
  updateVoiceSettingsSchema,
} from '@repo/contracts';
import {
  addUserApiKey,
  deleteUserApiKey,
  getApiKeysSummary,
  getAssistantProfile,
  getQuotaReport,
  getUiThemeSettings,
  getVoiceSettings,
  patchUserApiKey,
  updateAssistantProfile,
  updateUiThemeSettings,
  updateVoiceSettings,
} from '@repo/core';
import { requireAuth, type AppEnv } from '../../middleware/auth.js';

export const settingsRoutes = new Hono<AppEnv>();
settingsRoutes.use('*', requireAuth);

settingsRoutes.get('/api-key', async (c) => {
  const data = await getApiKeysSummary(c.get('user').id);
  return c.json(data);
});

settingsRoutes.post('/api-key', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = addApiKeySchema.parse(body);
  const data = await addUserApiKey(c.get('user').id, input);
  return c.json(data);
});

settingsRoutes.patch('/api-key', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = patchApiKeySchema.parse(body);
  const data = await patchUserApiKey(c.get('user').id, input);
  return c.json(data);
});

settingsRoutes.delete('/api-key', async (c) => {
  const idFromQuery = c.req.query('id')?.trim();
  const body = (await c.req.json().catch(() => null)) as { id?: string } | null;
  const targetId = idFromQuery || body?.id?.trim() || undefined;
  const data = await deleteUserApiKey(c.get('user').id, targetId);
  return c.json(data);
});

settingsRoutes.get('/assistant', async (c) => {
  const profile = await getAssistantProfile(c.get('user').id);
  return c.json({ profile });
});

settingsRoutes.put('/assistant', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateAssistantProfileSchema.parse(body);
  const profile = await updateAssistantProfile(c.get('user').id, input);
  return c.json({ profile });
});

settingsRoutes.get('/voice', async (c) => {
  const settings = await getVoiceSettings(c.get('user').id);
  return c.json({ settings });
});

settingsRoutes.put('/voice', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateVoiceSettingsSchema.parse(body);
  const settings = await updateVoiceSettings(c.get('user').id, input);
  return c.json({ settings });
});

settingsRoutes.get('/quota', async (c) => {
  const report = await getQuotaReport(c.get('user').id);
  return c.json(report);
});

settingsRoutes.get('/theme', async (c) => {
  const settings = await getUiThemeSettings(c.get('user').id);
  return c.json({ settings });
});

settingsRoutes.put('/theme', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateThemeSettingsSchema.parse(body);
  const settings = await updateUiThemeSettings(c.get('user').id, input);
  return c.json({ settings });
});
