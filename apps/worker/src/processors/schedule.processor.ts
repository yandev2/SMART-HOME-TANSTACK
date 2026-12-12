import { runDueSchedulesCycle } from '@repo/core';
import { logger } from '@repo/logger';

export async function processScheduleCycle(
  source: 'worker-bullmq' | 'worker-local',
): Promise<{ checked: number; executed: number }> {
  const result = await runDueSchedulesCycle(source);
  if (result.executed > 0) {
    logger.info(
      { source, checked: result.checked, executed: result.executed },
      'Executed scheduled smart-home device actions',
    );
  }
  return result;
}
