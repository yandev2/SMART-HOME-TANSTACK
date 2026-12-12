import { describe, expect, it } from 'vitest';
import type { DeviceScheduleDto } from '@repo/contracts';
import { evaluateDueActionsForSchedule, getZonedClock } from './evaluator.js';

function makeSchedule(overrides: Partial<DeviceScheduleDto> = {}): DeviceScheduleDto {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    userId: '22222222-2222-2222-2222-222222222222',
    name: 'Lampu Teras',
    targetType: 'device',
    deviceId: '33333333-3333-3333-3333-333333333333',
    wledDeviceId: null,
    roomId: null,
    scheduleKind: 'on_off_window',
    singleAction: 'on',
    turnOnTime: '18:00',
    turnOffTime: '06:00',
    daysOfWeek: [1, 2, 3, 4, 5], // Mon-Fri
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
    ...overrides,
  };
}

describe('Device schedule evaluator', () => {
  it('converts UTC timestamp to Asia/Jakarta local clock', () => {
    // 2026-12-14 is Monday; 11:00 UTC == 18:00 WIB
    const clock = getZonedClock(new Date('2026-12-14T11:00:00Z'), 'Asia/Jakarta');
    expect(clock.dateKey).toBe('2026-12-14');
    expect(clock.timeHHmm).toBe('18:00');
    expect(clock.dayOfWeek).toBe(1);
  });

  it('triggers ON at turnOnTime and OFF next morning for overnight Mon-Fri window', () => {
    const sc = makeSchedule();

    // Friday 18:00 WIB (11:00 UTC on 2026-12-18)
    const fridayOn = evaluateDueActionsForSchedule(sc, new Date('2026-12-18T11:00:00Z'));
    expect(fridayOn).toHaveLength(1);
    expect(fridayOn[0]?.action).toBe('on');

    // Saturday 06:00 WIB (2026-12-18 23:00 UTC) -> previous day was Friday (day 5), should turn OFF
    const saturdayOff = evaluateDueActionsForSchedule(sc, new Date('2026-12-18T23:00:00Z'));
    expect(saturdayOff).toHaveLength(1);
    expect(saturdayOff[0]?.action).toBe('off');

    // Sunday 06:00 WIB (2026-12-19 23:00 UTC) -> previous day was Saturday (day 6, not in Mon-Fri)
    const sundayOff = evaluateDueActionsForSchedule(sc, new Date('2026-12-19T23:00:00Z'));
    expect(sundayOff).toHaveLength(0);
  });

  it('prevents double triggering within the same minuteKey', () => {
    const sc = makeSchedule({
      lastTriggeredOnKey: '2026-12-14 18:00',
    });
    const triggers = evaluateDueActionsForSchedule(sc, new Date('2026-12-14T11:00:30Z'));
    expect(triggers).toHaveLength(0);
  });

  it('handles single-action runOnce schedule and flags disableAfter', () => {
    const sc = makeSchedule({
      scheduleKind: 'single',
      singleAction: 'off',
      turnOnTime: '23:30',
      turnOffTime: null,
      runOnce: true,
    });
    // 16:30 UTC == 23:30 WIB
    const triggers = evaluateDueActionsForSchedule(sc, new Date('2026-12-14T16:30:00Z'));
    expect(triggers).toHaveLength(1);
    expect(triggers[0]?.action).toBe('off');
    expect(triggers[0]?.shouldDisableAfter).toBe(true);
  });
});
