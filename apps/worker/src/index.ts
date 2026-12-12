import { cacheService, realtimeBus } from '@repo/core';
import { closeDb, configureDbPoolMax } from '@repo/db';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';
import { startBullMqScheduleWorker } from './queues/schedule-queue.js';
import { startLocalScheduleTicker } from './schedulers/local-ticker.js';

async function main() {
  configureDbPoolMax(serverEnv.DB_POOL_MAX_WORKER);

  const runner = serverEnv.REDIS_URL
    ? await startBullMqScheduleWorker({
        redisUrl: serverEnv.REDIS_URL,
        intervalMs: serverEnv.SCHEDULE_POLL_INTERVAL_MS,
      })
    : await startLocalScheduleTicker(serverEnv.SCHEDULE_POLL_INTERVAL_MS);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down Smart Home schedule worker gracefully...');
    await runner.close();
    await realtimeBus.close();
    await cacheService.close();
    await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error({ err }, 'Smart Home worker failed to start');
  process.exit(1);
});
