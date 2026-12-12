import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { logger } from '@repo/logger';
import { createDbClient } from './client.js';

async function main() {
  const migrationsFolder = resolve(dirname(fileURLToPath(import.meta.url)), '../drizzle');
  const { db, sqlClient } = createDbClient(2);
  try {
    logger.info({ migrationsFolder }, 'Running PostgreSQL migrations...');
    await migrate(db, { migrationsFolder });
    logger.info('PostgreSQL migrations completed.');
  } finally {
    await sqlClient.end({ timeout: 5 });
  }
}

main().catch((err) => {
  logger.error({ err }, 'Migration failed');
  process.exit(1);
});
