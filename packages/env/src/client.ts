import { z } from 'zod';

const clientEnvSchema = z.object({
  VITE_APP_NAME: z.string().min(1).default('Smart Home'),
  VITE_API_BASE_URL: z.string().default(''),
  VITE_APP_URL: z.string().default('http://localhost:3200'),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

function readImportMetaEnv(): Record<string, unknown> {
  const meta = import.meta as unknown as { env?: Record<string, unknown> };
  return meta.env ?? {};
}

export function getClientEnv(): ClientEnv {
  const raw = readImportMetaEnv();
  const parsed = clientEnvSchema.safeParse({
    VITE_APP_NAME: raw.VITE_APP_NAME,
    VITE_API_BASE_URL: raw.VITE_API_BASE_URL,
    VITE_APP_URL: raw.VITE_APP_URL,
  });

  if (!parsed.success) {
    return {
      VITE_APP_NAME: 'Smart Home',
      VITE_API_BASE_URL: '',
      VITE_APP_URL: 'http://localhost:3200',
    };
  }

  return parsed.data;
}

export const clientEnv: ClientEnv = getClientEnv();
