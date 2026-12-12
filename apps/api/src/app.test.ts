import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';

describe('@repo/api', () => {
  it('returns 200 on /health/live', async () => {
    const app = createApp();
    const res = await app.request('/health/live');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('rejects unauthenticated /api/rooms with 401', async () => {
    const app = createApp();
    const res = await app.request('/api/rooms');
    expect(res.status).toBe(401);
  });

  it('rejects missing x-device-token on /api/iot/sync with 401', async () => {
    const app = createApp();
    const res = await app.request('/api/iot/sync');
    expect(res.status).toBe(401);
  });
});
