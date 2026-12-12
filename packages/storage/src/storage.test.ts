import { describe, expect, it } from 'vitest';
import { readLocalBuffer, saveLocalBuffer } from './index.js';

describe('@repo/storage', () => {
  it('saves and reads a buffer safely', async () => {
    const key = `test/${crypto.randomUUID()}.txt`;
    await saveLocalBuffer(key, new TextEncoder().encode('smart-home'));
    const buf = await readLocalBuffer(key);
    expect(buf.toString('utf8')).toBe('smart-home');
  });
});
