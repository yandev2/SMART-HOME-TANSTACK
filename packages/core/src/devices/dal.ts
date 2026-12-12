import { and, asc, devices, eq, getDb, inArray, type DbTransaction } from '@repo/db';

export async function listDevicesByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db.select().from(devices).where(eq(devices.userId, userId)).orderBy(asc(devices.name));
}

export async function findDeviceById(userId: string, deviceId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(devices)
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertDevice(
  input: {
    userId: string;
    name: string;
    roomId: string | null;
    controllerId: string | null;
    aliases: string;
    gpioPin: number;
    activeLow: boolean;
    isOn: boolean;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(devices).values(input).returning();
  if (!created) throw new Error('Gagal membuat perangkat.');
  return created;
}

export async function updateDeviceRecord(
  userId: string,
  deviceId: string,
  patch: Partial<{
    name: string;
    roomId: string | null;
    controllerId: string | null;
    aliases: string;
    gpioPin: number;
    activeLow: boolean;
    isOn: boolean;
    updatedAt: Date;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(devices)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function updateDevicesStateByIds(
  userId: string,
  deviceIds: readonly string[],
  isOn: boolean,
  tx?: DbTransaction,
) {
  if (deviceIds.length === 0) return [];
  const db = tx ?? getDb();
  return db
    .update(devices)
    .set({ isOn, updatedAt: new Date() })
    .where(and(eq(devices.userId, userId), inArray(devices.id, [...deviceIds])))
    .returning();
}

export async function deleteDeviceById(userId: string, deviceId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(devices)
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)))
    .returning({ id: devices.id });
  return deleted ?? null;
}
