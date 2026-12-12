import { and, asc, controllers, eq, getDb, type DbTransaction } from '@repo/db';

export async function listControllersByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(controllers)
    .where(eq(controllers.userId, userId))
    .orderBy(asc(controllers.name));
}

export async function findControllerById(userId: string, controllerId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(controllers)
    .where(and(eq(controllers.id, controllerId), eq(controllers.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertController(
  userId: string,
  name: string,
  apiToken: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(controllers).values({ userId, name, apiToken }).returning();
  if (!created) throw new Error('Gagal membuat controller.');
  return created;
}

export async function updateControllerRecord(
  userId: string,
  controllerId: string,
  patch: { name?: string; apiToken?: string },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(controllers)
    .set(patch)
    .where(and(eq(controllers.id, controllerId), eq(controllers.userId, userId)))
    .returning();
  return updated ?? null;
}

export async function deleteControllerById(
  userId: string,
  controllerId: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(controllers)
    .where(and(eq(controllers.id, controllerId), eq(controllers.userId, userId)))
    .returning({ id: controllers.id });
  return deleted ?? null;
}
