import { describe, expect, it } from 'vitest';
import { getClientEnv } from './client.js';

describe('@repo/env', () => {
  it('provides safe defaults for clientEnv', () => {
    const env = getClientEnv();
    expect(env.VITE_APP_NAME).toBe('Smart Home');
  });
});
