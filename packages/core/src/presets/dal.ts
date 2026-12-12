import { and, asc, eq, getDb, presets, type DbTransaction } from '@repo/db';

export async function listPresetsByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db.select().from(presets).where(eq(presets.userId, userId)).orderBy(asc(presets.name));
}

export async function findPresetById(userId: string, presetId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(presets)
    .where(and(eq(presets.id, presetId), eq(presets.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertPreset(
  input: {
    userId: string;
    name: string;
    roomId: string | null;
    keywords: string;
    deviceIds: string[];
    turnOffOthers: boolean;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(presets).values(input).returning();
  if (!created) throw new Error('Gagal membuat preset.');
  return created;
}

export async function updatePresetRecord(
  userId: string,
  presetId: string,
  patch: {
    name?: string;
    roomId?: string | null;
    keywords?: string;
    deviceIds?: string[];
    turnOffOthers?: boolean;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(presets)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(presets.id, presetId), eq(presets.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deletePresetById(userId: string, presetId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(presets)
    .where(and(eq(presets.id, presetId), eq(presets.userId, userId)))
    .returning({ id: presets.id });
  return deleted ?? null;
}
