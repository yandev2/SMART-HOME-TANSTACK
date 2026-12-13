import { describe, expect, it } from 'vitest';
import { deleteLocalBuffer, readLocalBuffer, saveLocalBuffer } from './index.js';

describe('@repo/storage', () => {
  it('saves, reads, and deletes a buffer safely', async () => {
    const key = `test/${crypto.randomUUID()}.txt`;
    await saveLocalBuffer(key, new TextEncoder().encode('smart-home'));
    const buf = await readLocalBuffer(key);
    expect(buf.toString('utf8')).toBe('smart-home');
    await deleteLocalBuffer(key);
  });

  it('rejects path traversal attempts', async () => {
    await expect(saveLocalBuffer('../outside.txt', new Uint8Array([1]))).rejects.toThrow(
      'Invalid storage path',
    );
    await expect(readLocalBuffer('..\\..\\etc\\passwd')).rejects.toThrow('Invalid storage path');
  });
});
