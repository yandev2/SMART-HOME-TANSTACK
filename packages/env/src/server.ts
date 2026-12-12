import { z } from 'zod';
import { loadMonorepoEnv } from './load.js';

loadMonorepoEnv();

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((val) => {
  if (typeof val === 'boolean') return val;
  const normalized = val.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
});

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().min(1).default('Smart Home'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),

  API_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  API_HOST: z.string().min(1).default('0.0.0.0'),
  WEB_PORT: z.coerce.number().int().min(1).max(65535).default(3200),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3200'),

  DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection string'),
  DB_POOL_MAX_API: z.coerce.number().int().min(1).max(100).default(15),
  DB_POOL_MAX_WORKER: z.coerce.number().int().min(1).max(50).default(5),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),
  SCHEDULE_POLL_INTERVAL_MS: z.coerce.number().int().min(5000).max(60000).default(15000),

  REDIS_URL: z
    .string()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined)),

  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  APP_ENCRYPTION_KEY: z.string().min(32, 'APP_ENCRYPTION_KEY must be at least 32 characters'),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).default(604800),
  COOKIE_SECURE: booleanFromEnv.default(false),
  ALLOW_PUBLIC_REGISTRATION: booleanFromEnv.default(true),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(120),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60000),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().min(1).default('./apps/api/storage'),
  STORAGE_MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(100).default(5),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid server environment variables:\n${details}`);
  }

  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

export const serverEnv: ServerEnv = getServerEnv();
