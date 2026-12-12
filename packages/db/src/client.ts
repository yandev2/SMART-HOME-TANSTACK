import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { serverEnv } from '@repo/env/server';
import * as schema from './schema/tables.js';

export type AppDatabase = ReturnType<typeof createDbClient>['db'];
export type DbTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

function sanitizePostgresUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    // `schema` adalah query param khusus Prisma; postgres.js meneruskannya sebagai GUC PostgreSQL dan ditolak
    parsed.searchParams.delete('schema');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function createDbClient(maxConnections = serverEnv.DB_POOL_MAX_API) {
  const sqlClient = postgres(sanitizePostgresUrl(serverEnv.DATABASE_URL), {
    max: maxConnections,
    idle_timeout: Math.floor(serverEnv.DB_IDLE_TIMEOUT_MS / 1000),
    connect_timeout: Math.floor(serverEnv.DB_CONNECTION_TIMEOUT_MS / 1000),
    prepare: true,
  });

  const db = drizzle(sqlClient, { schema });
  return { db, sqlClient };
}

let sharedClient: ReturnType<typeof createDbClient> | null = null;
let configuredPoolMax = serverEnv.DB_POOL_MAX_API;

export function configureDbPoolMax(maxConnections: number): void {
  configuredPoolMax = Math.max(1, Math.floor(maxConnections));
}

export function getDb(): AppDatabase {
  if (!sharedClient) {
    sharedClient = createDbClient(configuredPoolMax);
  }
  return sharedClient.db;
}

export async function closeDb(): Promise<void> {
  if (sharedClient) {
    await sharedClient.sqlClient.end({ timeout: 5 });
    sharedClient = null;
  }
}
