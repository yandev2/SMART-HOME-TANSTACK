import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { logger } from '@repo/logger';
import { processScheduleCycle } from '../processors/schedule.processor.js';

const SCHEDULE_QUEUE_NAME = 'smart-home-schedules';
const REPEATABLE_JOB_NAME = 'evaluate-device-schedules';

function parseRedisConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace(/^\//, '').trim();
  const dbNum = dbPath ? Number(dbPath) : undefined;
  return {
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(typeof dbNum === 'number' && Number.isInteger(dbNum) ? { db: dbNum } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

export async function startBullMqScheduleWorker(params: {
  redisUrl: string;
  intervalMs: number;
}): Promise<{ close: () => Promise<void> }> {
  const connection = parseRedisConnection(params.redisUrl);

  const queue = new Queue(SCHEDULE_QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      removeOnComplete: 50,
      removeOnFail: 50,
    },
  });

  await queue.upsertJobScheduler(
    REPEATABLE_JOB_NAME,
    { every: params.intervalMs },
    {
      name: REPEATABLE_JOB_NAME,
      data: { kind: 'schedule-tick' },
    },
  );

  const worker = new Worker(
    SCHEDULE_QUEUE_NAME,
    async () => processScheduleCycle('worker-bullmq'),
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'BullMQ schedule job failed');
  });

  // Trigger initial evaluation so heartbeat and immediate schedules don't wait 1 full interval
  await processScheduleCycle('worker-bullmq').catch((err) => {
    logger.warn({ err: String(err) }, 'Initial BullMQ schedule cycle warning');
  });

  logger.info(
    { queue: SCHEDULE_QUEUE_NAME, intervalMs: params.intervalMs },
    'BullMQ + Redis schedule worker started',
  );

  return {
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
