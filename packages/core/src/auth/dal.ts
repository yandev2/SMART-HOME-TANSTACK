import {
  eq,
  ne,
  lt,
  gt,
  and,
  getDb,
  sessions,
  userSettings,
  users,
  type DbTransaction,
} from '@repo/db';

export async function findUserByEmail(email: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return rows[0] ?? null;
}

export async function findUserById(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
}

export async function createUserRecord(
  input: { email: string; passwordHash: string; fullName: string },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db
    .insert(users)
    .values({
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      fullName: input.fullName,
    })
    .returning();
  if (!created) throw new Error('Failed to insert user');

  await db.insert(userSettings).values({
    userId: created.id,
  });

  return created;
}

export async function insertSession(
  input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    userAgent: string | null;
    ipAddress: string | null;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(sessions).values(input).returning();
  return created;
}

export async function findValidSessionByTokenHash(tokenHash: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const now = new Date();
  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      role: users.role,
      isActive: users.isActive,
      subscriptionExpiresAt: users.subscriptionExpiresAt,
      monthlyPriceIdr: users.monthlyPriceIdr,
      createdAt: users.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);
  return rows[0] ?? null;
}

export async function listSessionTokenHashesByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select({ tokenHash: sessions.tokenHash })
    .from(sessions)
    .where(eq(sessions.userId, userId));
}

export async function deleteSessionByTokenHash(tokenHash: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function deleteUserSessions(
  userId: string,
  keepSessionId?: string,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const condition = keepSessionId
    ? and(eq(sessions.userId, userId), ne(sessions.id, keepSessionId))
    : eq(sessions.userId, userId);
  await db.delete(sessions).where(condition);
}

export async function deleteExpiredSessions(tx?: DbTransaction) {
  const db = tx ?? getDb();
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}

export async function updateUserProfileRecord(
  userId: string,
  input: { fullName: string; email: string; passwordHash?: string },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(users)
    .set({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();
  return updated ?? null;
}
