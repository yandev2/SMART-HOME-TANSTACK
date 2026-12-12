import { describe, expect, it } from 'vitest';
import { logger } from './index.js';

describe('@repo/logger', () => {
  it('creates a configured pino logger instance', () => {
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
  });
});
