import { describe, expect, it } from 'vitest';
import { evaluateDueActionsForSchedule } from '@repo/core';
import type { DeviceScheduleDto } from '@repo/contracts';

describe('@repo/worker schedule evaluator integration', () => {
  it('evaluates Asia/Jakarta schedule windows accurately', () => {
    const schedule: DeviceScheduleDto = {
      id: '00000000-0000-0000-0000-000000000001',
      userId: '00000000-0000-0000-0000-000000000002',
      name: 'Lampu Teras',
      targetType: 'device',
      deviceId: '00000000-0000-0000-0000-000000000003',
      wledDeviceId: null,
      roomId: null,
      scheduleKind: 'on_off_window',
      singleAction: 'on',
      turnOnTime: '18:00',
      turnOffTime: '06:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      runOnce: false,
      timezone: 'Asia/Jakarta',
      wledPayload: null,
      isEnabled: true,
      lastTriggeredOnKey: null,
      lastTriggeredOffKey: null,
      lastExecutedAt: null,
      lastStatus: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 11:00 UTC == 18:00 WIB (Asia/Jakarta)
    const triggers = evaluateDueActionsForSchedule(schedule, new Date('2026-12-12T11:00:00Z'));
    expect(triggers).toHaveLength(1);
    expect(triggers[0]?.action).toBe('on');
  });
});
