import { and, asc, eq, getDb, wledDevices, wledPresets, type DbTransaction } from '@repo/db';

export async function listWledDevicesByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(wledDevices)
    .where(eq(wledDevices.userId, userId))
    .orderBy(asc(wledDevices.name));
}

export async function findWledDeviceById(userId: string, wledId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(wledDevices)
    .where(and(eq(wledDevices.id, wledId), eq(wledDevices.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertWledDevice(
  input: {
    userId: string;
    roomId: string | null;
    name: string;
    aliases: string;
    apiToken: string;
    gpioPin: number;
    ledCount: number;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(wledDevices).values(input).returning();
  if (!created) throw new Error('Gagal membuat perangkat WLED.');
  return created;
}

export async function updateWledDeviceRecord(
  userId: string,
  wledId: string,
  patch: Partial<{
    roomId: string | null;
    name: string;
    aliases: string;
    apiToken: string;
    gpioPin: number;
    ledCount: number;
    isOn: boolean;
    brightness: number;
    colorHex: string;
    effect: string;
    speed: number;
    smoothness: number;
    activePresetId: string | null;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(wledDevices)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(wledDevices.id, wledId), eq(wledDevices.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteWledDeviceById(userId: string, wledId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(wledDevices)
    .where(and(eq(wledDevices.id, wledId), eq(wledDevices.userId, userId)))
    .returning({ id: wledDevices.id });
  return deleted ?? null;
}

export async function listWledPresetsByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(wledPresets)
    .where(eq(wledPresets.userId, userId))
    .orderBy(asc(wledPresets.name));
}

export async function findWledPresetById(userId: string, presetId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(wledPresets)
    .where(and(eq(wledPresets.id, presetId), eq(wledPresets.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertWledPreset(
  input: {
    userId: string;
    wledDeviceId: string | null;
    name: string;
    keywords: string;
    isOn: boolean;
    colorHex: string;
    brightness: number;
    effect: string;
    speed: number;
    smoothness: number;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(wledPresets).values(input).returning();
  if (!created) throw new Error('Gagal membuat preset WLED.');
  return created;
}

export async function updateWledPresetRecord(
  userId: string,
  presetId: string,
  patch: Partial<{
    wledDeviceId: string | null;
    name: string;
    keywords: string;
    isOn: boolean;
    colorHex: string;
    brightness: number;
    effect: string;
    speed: number;
    smoothness: number;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(wledPresets)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(wledPresets.id, presetId), eq(wledPresets.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteWledPresetById(userId: string, presetId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(wledPresets)
    .where(and(eq(wledPresets.id, presetId), eq(wledPresets.userId, userId)))
    .returning({ id: wledPresets.id });
  return deleted ?? null;
}
