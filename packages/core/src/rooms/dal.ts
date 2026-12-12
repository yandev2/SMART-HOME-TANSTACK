import { and, asc, eq, getDb, rooms, type DbTransaction } from '@repo/db';

export async function listRoomsByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db.select().from(rooms).where(eq(rooms.userId, userId)).orderBy(asc(rooms.name));
}

export async function findRoomById(userId: string, roomId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.id, roomId), eq(rooms.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertRoom(userId: string, name: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [created] = await db.insert(rooms).values({ userId, name }).returning();
  if (!created) throw new Error('Gagal membuat ruangan.');
  return created;
}

export async function updateRoomName(
  userId: string,
  roomId: string,
  name: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(rooms)
    .set({ name })
    .where(and(eq(rooms.id, roomId), eq(rooms.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteRoomById(userId: string, roomId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(rooms)
    .where(and(eq(rooms.id, roomId), eq(rooms.userId, userId)))
    .returning({ id: rooms.id });
  return deleted ?? null;
}
