import { describe, expect, it } from 'vitest';
import { detectEmotionFromStreamText } from './ai/emotion.js';
import { isPrivateIp } from './avatar/service.js';
import { detectImageMimeFromMagicBytes } from './common/image-security.js';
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

  it('blocks private IPv4, IPv6, and cloud metadata ranges for SSRF defense', () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('100.64.0.1')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('fe90::1')).toBe(true);
    expect(isPrivateIp('2002:7f00:1::1')).toBe(true);
    expect(isPrivateIp('8.8.8.8')).toBe(false);
  });

  it('validates real image magic bytes and rejects fake payloads', () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const svgFake = new TextEncoder().encode('<svg onload=alert(1)></svg>');
    expect(detectImageMimeFromMagicBytes(pngHeader)).toBe('image/png');
    expect(detectImageMimeFromMagicBytes(svgFake)).toBeNull();
  });
});
