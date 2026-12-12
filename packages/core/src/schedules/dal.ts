import {
  and,
  asc,
  desc,
  deviceSchedules,
  eq,
  getDb,
  scheduleExecutionLogs,
  type DbTransaction,
} from '@repo/db';

export async function listDeviceSchedulesByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(deviceSchedules)
    .where(eq(deviceSchedules.userId, userId))
    .orderBy(asc(deviceSchedules.turnOnTime), asc(deviceSchedules.name));
}

export async function listAllEnabledDeviceSchedules(tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db.select().from(deviceSchedules).where(eq(deviceSchedules.isEnabled, true));
}

export async function findDeviceScheduleById(
  userId: string,
  scheduleId: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(deviceSchedules)
    .where(and(eq(deviceSchedules.id, scheduleId), eq(deviceSchedules.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertDeviceSchedule(
  input: {
    userId: string;
    name: string;
    targetType: string;
    deviceId: string | null;
    wledDeviceId: string | null;
    roomId: string | null;
    scheduleKind: string;
    singleAction: string;
    turnOnTime: string;
    turnOffTime: string | null;
    daysOfWeek: number[];
    runOnce: boolean;
    timezone: string;
    wledPayload: unknown | null;
    isEnabled: boolean;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(deviceSchedules).values(input).returning();
  if (!created) throw new Error('Gagal menyimpan jadwal perangkat.');
  return created;
}

export async function updateDeviceScheduleRecord(
  userId: string,
  scheduleId: string,
  patch: Partial<{
    name: string;
    targetType: string;
    deviceId: string | null;
    wledDeviceId: string | null;
    roomId: string | null;
    scheduleKind: string;
    singleAction: string;
    turnOnTime: string;
    turnOffTime: string | null;
    daysOfWeek: number[];
    runOnce: boolean;
    timezone: string;
    wledPayload: unknown | null;
    isEnabled: boolean;
    lastTriggeredOnKey: string | null;
    lastTriggeredOffKey: string | null;
    lastExecutedAt: Date | null;
    lastStatus: string | null;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(deviceSchedules)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(deviceSchedules.id, scheduleId), eq(deviceSchedules.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteDeviceScheduleById(
  userId: string,
  scheduleId: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(deviceSchedules)
    .where(and(eq(deviceSchedules.id, scheduleId), eq(deviceSchedules.userId, userId)))
    .returning({ id: deviceSchedules.id });
  return deleted ?? null;
}

export async function insertScheduleExecutionLog(
  input: {
    userId: string;
    scheduleId: string;
    scheduleName: string;
    action: string;
    status: string;
    source: string;
    message: string;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(scheduleExecutionLogs).values(input).returning();
  if (!created) throw new Error('Gagal mencatat log eksekusi jadwal.');
  return created;
}

export async function listScheduleExecutionLogsByUser(
  userId: string,
  limit = 25,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(scheduleExecutionLogs)
    .where(eq(scheduleExecutionLogs.userId, userId))
    .orderBy(desc(scheduleExecutionLogs.executedAt))
    .limit(limit);
}
