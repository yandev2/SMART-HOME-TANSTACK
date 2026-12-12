import { logger } from '@repo/logger';
import { processScheduleCycle } from '../processors/schedule.processor.js';

export async function startLocalScheduleTicker(
  intervalMs: number,
): Promise<{ close: () => Promise<void> }> {
  let running = false;
  let closed = false;

  const tick = async () => {
    if (running || closed) return;
    running = true;
    try {
      await processScheduleCycle('worker-local');
    } catch (err) {
      logger.error({ err: String(err) }, 'Local schedule ticker cycle failed');
    } finally {
      running = false;
    }
  };

  await tick();
  const timer = setInterval(() => {
    void tick();
  }, intervalMs);

  logger.info(
    { intervalMs },
    'Local schedule ticker started (REDIS_URL not set; BullMQ/Redis disabled for local dev)',
  );

  return {
    close: () => {
      closed = true;
      clearInterval(timer);
      return Promise.resolve();
    },
  };
}
