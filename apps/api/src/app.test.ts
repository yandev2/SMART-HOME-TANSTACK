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

  it('blocks cross-origin state-changing requests (CSRF defense)', async () => {
    const app = createApp();
    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'password123' }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects oversized payloads on /api/iot/sync with 413', async () => {
    const app = createApp();
    const hugeBody = 'a'.repeat(20_000);
    const res = await app.request('/api/iot/sync', {
      method: 'POST',
      headers: {
        'x-device-token': '0123456789abcdef0123456789abcdef',
      },
      body: hugeBody,
    });
    expect(res.status).toBe(413);
  });
});
