import type { DeviceScheduleDto, ScheduleAction } from '@repo/contracts';

export interface ZonedClock {
  readonly dateKey: string; // YYYY-MM-DD
  readonly timeHHmm: string; // HH:mm
  readonly minuteKey: string; // YYYY-MM-DD HH:mm
  readonly dayOfWeek: number; // 0 = Sun .. 6 = Sat
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function getZonedClock(now: Date, timeZone: string): ZonedClock {
  let safeTz = timeZone.trim() || 'Asia/Jakarta';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: safeTz }).format(now);
  } catch {
    safeTz = 'Asia/Jakarta';
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const rawHour = getPart('hour');
  const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
  const minute = getPart('minute').padStart(2, '0');
  const weekdayShort = getPart('weekday').toLowerCase().slice(0, 3);
  const dayOfWeek = WEEKDAY_MAP[weekdayShort] ?? 0;

  const dateKey = `${year}-${month}-${day}`;
  const timeHHmm = `${hour}:${minute}`;
  return {
    dateKey,
    timeHHmm,
    minuteKey: `${dateKey} ${timeHHmm}`,
    dayOfWeek,
  };
}

export interface EvaluatedScheduleTrigger {
  readonly schedule: DeviceScheduleDto;
  readonly action: ScheduleAction;
  readonly minuteKey: string;
  readonly shouldDisableAfter: boolean;
}

/**
 * Mengevaluasi jadwal terhadap jam & hari lokal di timezone masing-masing aturan.
 * Mendukung mode `on_off_window` (termasuk rentang lintas tengah malam seperti 18:00 -> 06:00)
 * dan mode `single` (aksi tunggal ON atau OFF).
 */
export function evaluateDueActionsForSchedule(
  schedule: DeviceScheduleDto,
  now: Date,
): EvaluatedScheduleTrigger[] {
  if (!schedule.isEnabled) return [];

  const clock = getZonedClock(now, schedule.timezone);
  const days = new Set(schedule.daysOfWeek);
  const prevDayOfWeek = (clock.dayOfWeek + 6) % 7;
  const triggers: EvaluatedScheduleTrigger[] = [];

  if (schedule.scheduleKind === 'single') {
    const matchesDay = schedule.runOnce || days.has(clock.dayOfWeek);
    if (!matchesDay || clock.timeHHmm !== schedule.turnOnTime) {
      return [];
    }
    const action = schedule.singleAction;
    const prevKey = action === 'on' ? schedule.lastTriggeredOnKey : schedule.lastTriggeredOffKey;
    if (prevKey === clock.minuteKey) {
      return [];
    }
    triggers.push({
      schedule,
      action,
      minuteKey: clock.minuteKey,
      shouldDisableAfter: schedule.runOnce,
    });
    return triggers;
  }

  // Mode 'on_off_window': jam nyala & jam mati dalam satu aturan
  const matchesOnDay = schedule.runOnce || days.has(clock.dayOfWeek);
  if (
    matchesOnDay &&
    clock.timeHHmm === schedule.turnOnTime &&
    schedule.lastTriggeredOnKey !== clock.minuteKey
  ) {
    triggers.push({
      schedule,
      action: 'on',
      minuteKey: clock.minuteKey,
      shouldDisableAfter: false,
    });
  }

  if (schedule.turnOffTime) {
    const isOvernight = schedule.turnOffTime < schedule.turnOnTime;
    const expectedDayMatches = isOvernight ? days.has(prevDayOfWeek) : days.has(clock.dayOfWeek);
    const matchesOffDay = schedule.runOnce
      ? Boolean(schedule.lastTriggeredOnKey) || expectedDayMatches
      : expectedDayMatches;

    if (
      matchesOffDay &&
      clock.timeHHmm === schedule.turnOffTime &&
      schedule.lastTriggeredOffKey !== clock.minuteKey
    ) {
      triggers.push({
        schedule,
        action: 'off',
        minuteKey: clock.minuteKey,
        shouldDisableAfter: schedule.runOnce,
      });
    }
  }

  return triggers;
}
