import {
  and,
  billingConfigs,
  desc,
  devices,
  eq,
  getDb,
  sql,
  subscriptionInvoices,
  userSettings,
  users,
  wledDevices,
  type DbTransaction,
} from '@repo/db';

export async function listTenantUsers(tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db.select().from(users).where(eq(users.role, 'tenant')).orderBy(desc(users.createdAt));
}

export async function countDevicesPerUser(tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select({
      userId: devices.userId,
      count: sql<number>`count(*)::int`,
    })
    .from(devices)
    .groupBy(devices.userId);
}

export async function countWledsPerUser(tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select({
      userId: wledDevices.userId,
      count: sql<number>`count(*)::int`,
    })
    .from(wledDevices)
    .groupBy(wledDevices.userId);
}

export async function findTenantById(tenantId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.id, tenantId), eq(users.role, 'tenant')))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertTenantUser(
  input: {
    email: string;
    passwordHash: string;
    fullName: string;
    monthlyPriceIdr: number;
    subscriptionExpiresAt: Date;
    isActive: boolean;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db
    .insert(users)
    .values({
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      role: 'tenant',
      monthlyPriceIdr: input.monthlyPriceIdr,
      subscriptionExpiresAt: input.subscriptionExpiresAt,
      isActive: input.isActive,
    })
    .returning();
  if (!created) throw new Error('Gagal membuat akun tenant.');

  await db.insert(userSettings).values({ userId: created.id });
  return created;
}

export async function updateTenantUserRecord(
  tenantId: string,
  patch: Partial<{
    fullName: string;
    passwordHash: string;
    monthlyPriceIdr: number;
    subscriptionExpiresAt: Date;
    isActive: boolean;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(users)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(users.id, tenantId), eq(users.role, 'tenant')))
    .returning();
  return updated ?? null;
}

export async function deleteTenantUserById(tenantId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const [deleted] = await db
    .delete(users)
    .where(and(eq(users.id, tenantId), eq(users.role, 'tenant')))
    .returning({ id: users.id });
  return deleted ?? null;
}

export async function getBillingConfigRow(tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(billingConfigs)
    .where(eq(billingConfigs.id, 'default'))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertBillingConfigRow(
  input: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    paymentInstructions: string;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [saved] = await db
    .insert(billingConfigs)
    .values({ id: 'default', ...input, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: billingConfigs.id,
      set: { ...input, updatedAt: new Date() },
    })
    .returning();
  if (!saved) throw new Error('Gagal menyimpan konfigurasi rekening.');
  return saved;
}

export async function insertSubscriptionInvoice(
  input: {
    userId: string;
    months: number;
    unitPriceIdr: number;
    totalAmountIdr: number;
    paymentNote: string;
    proofImageData: string | null;
  },
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [created] = await db.insert(subscriptionInvoices).values(input).returning();
  if (!created) throw new Error('Gagal membuat tagihan perpanjangan.');
  return created;
}

export async function listInvoicesByUser(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select()
    .from(subscriptionInvoices)
    .where(eq(subscriptionInvoices.userId, userId))
    .orderBy(desc(subscriptionInvoices.createdAt))
    .limit(50);
}

export async function listAllInvoicesWithUser(tx?: DbTransaction) {
  const db = tx ?? getDb();
  return db
    .select({
      invoice: subscriptionInvoices,
      userEmail: users.email,
      userFullName: users.fullName,
    })
    .from(subscriptionInvoices)
    .innerJoin(users, eq(subscriptionInvoices.userId, users.id))
    .orderBy(desc(subscriptionInvoices.createdAt))
    .limit(100);
}

export async function findInvoiceById(invoiceId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db
    .select()
    .from(subscriptionInvoices)
    .where(eq(subscriptionInvoices.id, invoiceId))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateInvoiceRecord(
  invoiceId: string,
  patch: Partial<{
    status: string;
    reviewedByUserId: string;
    reviewedNote: string;
    periodStartAt: Date;
    periodEndAt: Date;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [updated] = await db
    .update(subscriptionInvoices)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(subscriptionInvoices.id, invoiceId))
    .returning();
  return updated ?? null;
}
