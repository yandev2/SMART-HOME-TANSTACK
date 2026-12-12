import { describe, expect, it } from 'vitest';
import { detectEmotionFromStreamText } from './ai/emotion.js';
import { parsePinUpdates } from './iot/service.js';

describe('@repo/core', () => {
  it('detects emotion from stream text', () => {
    expect(detectEmotionFromStreamText('Siap bos, lampu sudah menyala! ✨')).toBe('happy');
    expect(detectEmotionFromStreamText('', 'Coba pasang ekspresi malu')).toBe('shy');
  });

  it('parses valid ESP8266 pin updates safely', () => {
    const parsed = parsePinUpdates(
      JSON.stringify({
        updates: [
          { pin: 5, on: true },
          { pin: 99, on: false },
        ],
      }),
    );
    expect(parsed).toEqual([{ pin: 5, on: true }]);
  });
});
