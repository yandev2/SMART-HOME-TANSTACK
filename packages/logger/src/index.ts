import pino from 'pino';
import { serverEnv } from '@repo/env/server';

const REDACT_PATHS = [
  'password',
  'passwordHash',
  'token',
  'apiToken',
  'apiKey',
  'encryptedGeminiApiKey',
  'authorization',
  'cookie',
  '*.password',
  '*.token',
  '*.apiToken',
  '*.apiKey',
  '*.authorization',
  '*.cookie',
];

export const logger = pino({
  name: serverEnv.APP_NAME,
  level: serverEnv.LOG_LEVEL,
  redact: {
    paths: REDACT_PATHS,
    censor: '[REDACTED]',
  },
  ...(serverEnv.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});

export type AppLogger = typeof logger;
