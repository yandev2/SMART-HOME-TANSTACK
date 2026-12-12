import { describe, expect, it } from 'vitest';
import { hexToRgb, sanitizeHexColor } from './constants.js';
import { createDeviceSchema } from './smart-home.js';

describe('@repo/contracts', () => {
  it('validates createDeviceSchema defaults', () => {
    const parsed = createDeviceSchema.parse({ name: 'Lampu Teras' });
    expect(parsed.gpioPin).toBe(5);
    expect(parsed.activeLow).toBe(true);
  });

  it('sanitizes hex color and converts to rgb', () => {
    expect(sanitizeHexColor('ff00aa')).toBe('#FF00AA');
    expect(hexToRgb('#FF00AA')).toEqual({ r: 255, g: 0, b: 170 });
  });
});
