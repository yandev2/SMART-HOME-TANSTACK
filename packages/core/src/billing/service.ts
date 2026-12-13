import { randomUUID } from 'node:crypto';
import type {
  BillingConfigDto,
  InvoiceStatus,
  SubscriptionInvoiceDto,
  TenantSummaryDto,
} from '@repo/contracts';
import { getDb } from '@repo/db';
import { serverEnv } from '@repo/env/server';
import { readLocalBuffer, saveLocalBuffer } from '@repo/storage';
import { findUserByEmail, findUserById } from '../auth/dal.js';
import { hashPassword } from '../auth/password.js';
import {
  computeSubscriptionMeta,
  invalidateUserSessionCaches,
  revokeAllUserSessions,
} from '../auth/service.js';
import { ConflictError, NotFoundError, ValidationError } from '../common/errors.js';
import {
  decodeValidatedImageDataUrl,
  detectImageMimeFromMagicBytes,
  imageMimeToExtension,
} from '../common/image-security.js';
import {
  countDevicesPerUser,
  countWledsPerUser,
  deleteTenantUserById,
  findInvoiceById,
  findTenantById,
  getBillingConfigRow,
  insertSubscriptionInvoice,
  insertTenantUser,
  listAllInvoicesWithUser,
  listInvoicesByUser,
  listTenantUsers,
  updateInvoiceRecord,
  updateTenantUserRecord,
  upsertBillingConfigRow,
} from './dal.js';

function parseSubscriptionDate(raw: string): Date {
  const trimmed = raw.trim();
  // Support YYYY-MM-DD (end of day WIB) or full ISO string
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = dateOnly ? new Date(`${trimmed}T23:59:59+07:00`) : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError('Format tanggal masa langganan tidak valid.');
  }
  return parsed;
}

function addCalendarMonths(baseDate: Date, months: number): Date {
  const next = new Date(baseDate.getTime());
  next.setMonth(next.getMonth() + months);
  return next;
}

function toInvoiceStatus(raw: string): InvoiceStatus {
  if (raw === 'approved' || raw === 'rejected') return raw;
  return 'pending';
}

function toTenantDto(
  row: Awaited<ReturnType<typeof listTenantUsers>>[number],
  deviceCount = 0,
  wledCount = 0,
): TenantSummaryDto {
  const sub = computeSubscriptionMeta({
    role: row.role,
    isActive: row.isActive,
    subscriptionExpiresAt: row.subscriptionExpiresAt,
  });
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: sub.role,
    isActive: row.isActive,
    subscriptionExpiresAt: row.subscriptionExpiresAt
      ? row.subscriptionExpiresAt.toISOString()
      : null,
    monthlyPriceIdr: row.monthlyPriceIdr,
    subscriptionStatus: sub.subscriptionStatus,
    daysRemaining: sub.daysRemaining,
    deviceCount,
    wledCount,
    createdAt: row.createdAt.toISOString(),
  };
}

const STORAGE_REF_PREFIX = 'storage:';

function resolveInvoiceProofUrl(
  rawProof: string | null,
  invoiceId: string,
  audience: 'tenant' | 'admin',
): string | null {
  if (!rawProof) return null;
  if (rawProof.startsWith(STORAGE_REF_PREFIX)) {
    return audience === 'admin'
      ? `/api/admin/invoices/${invoiceId}/proof`
      : `/api/billing/invoices/${invoiceId}/proof`;
  }
  return rawProof;
}

function toInvoiceDto(
  row: Awaited<ReturnType<typeof listInvoicesByUser>>[number],
  userMeta?: { userEmail: string; userFullName: string },
  audience: 'tenant' | 'admin' = 'tenant',
): SubscriptionInvoiceDto {
  return {
    id: row.id,
    userId: row.userId,
    ...(userMeta ? { userEmail: userMeta.userEmail, userFullName: userMeta.userFullName } : {}),
    months: row.months,
    unitPriceIdr: row.unitPriceIdr,
    totalAmountIdr: row.totalAmountIdr,
    paymentNote: row.paymentNote,
    proofImageData: resolveInvoiceProofUrl(row.proofImageData, row.id, audience),
    status: toInvoiceStatus(row.status),
    reviewedNote: row.reviewedNote,
    periodStartAt: row.periodStartAt ? row.periodStartAt.toISOString() : null,
    periodEndAt: row.periodEndAt ? row.periodEndAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listTenantsForAdmin(): Promise<TenantSummaryDto[]> {
  const [rows, deviceCounts, wledCounts] = await Promise.all([
    listTenantUsers(),
    countDevicesPerUser(),
    countWledsPerUser(),
  ]);
  const devMap = new Map(deviceCounts.map((d) => [d.userId, d.count]));
  const wledMap = new Map(wledCounts.map((w) => [w.userId, w.count]));
  return rows.map((r) => toTenantDto(r, devMap.get(r.id) ?? 0, wledMap.get(r.id) ?? 0));
}

export async function createTenantByAdmin(input: {
  email: string;
  password: string;
  fullName: string;
  monthlyPriceIdr: number;
  subscriptionExpiresAt: string;
  isActive: boolean;
}): Promise<TenantSummaryDto> {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new ConflictError('Email ini sudah terdaftar di sistem.');
  }
  const expiresAt = parseSubscriptionDate(input.subscriptionExpiresAt);
  const passwordHash = await hashPassword(input.password);
  const created = await insertTenantUser({
    email: input.email,
    passwordHash,
    fullName: input.fullName.trim(),
    monthlyPriceIdr: input.monthlyPriceIdr,
    subscriptionExpiresAt: expiresAt,
    isActive: input.isActive,
  });
  return toTenantDto(created, 0, 0);
}

export async function updateTenantByAdmin(
  tenantId: string,
  patch: {
    fullName?: string | undefined;
    password?: string | undefined;
    monthlyPriceIdr?: number | undefined;
    subscriptionExpiresAt?: string | undefined;
    isActive?: boolean | undefined;
  },
): Promise<TenantSummaryDto> {
  const existing = await findTenantById(tenantId);
  if (!existing) throw new NotFoundError('Akun tenant tidak ditemukan.');

  const cleanPatch: Parameters<typeof updateTenantUserRecord>[1] = {};
  if (patch.fullName !== undefined) cleanPatch.fullName = patch.fullName.trim();
  if (patch.password !== undefined) cleanPatch.passwordHash = await hashPassword(patch.password);
  if (patch.monthlyPriceIdr !== undefined) cleanPatch.monthlyPriceIdr = patch.monthlyPriceIdr;
  if (patch.subscriptionExpiresAt !== undefined) {
    cleanPatch.subscriptionExpiresAt = parseSubscriptionDate(patch.subscriptionExpiresAt);
  }
  if (patch.isActive !== undefined) cleanPatch.isActive = patch.isActive;

  const updated = await updateTenantUserRecord(tenantId, cleanPatch);
  if (!updated) throw new NotFoundError('Akun tenant tidak ditemukan.');

  if (patch.password !== undefined || patch.isActive === false) {
    await revokeAllUserSessions(tenantId);
  } else {
    await invalidateUserSessionCaches(tenantId);
  }
  return toTenantDto(updated);
}

export async function deleteTenantByAdmin(tenantId: string): Promise<void> {
  await invalidateUserSessionCaches(tenantId);
  const deleted = await deleteTenantUserById(tenantId);
  if (!deleted) throw new NotFoundError('Akun tenant tidak ditemukan.');
}

export async function getBillingConfig(): Promise<BillingConfigDto> {
  const row = await getBillingConfigRow();
  if (!row) {
    return {
      bankName: 'BCA',
      accountNumber: '1234567890',
      accountHolder: 'Smart Home Vendor',
      paymentInstructions:
        'Transfer sesuai nominal tagihan lalu unggah bukti transfer / tulis catatan pembayaran.',
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    bankName: row.bankName,
    accountNumber: row.accountNumber,
    accountHolder: row.accountHolder,
    paymentInstructions: row.paymentInstructions,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateBillingConfig(input: {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  paymentInstructions: string;
}): Promise<BillingConfigDto> {
  const saved = await upsertBillingConfigRow({
    bankName: input.bankName.trim(),
    accountNumber: input.accountNumber.trim(),
    accountHolder: input.accountHolder.trim(),
    paymentInstructions: input.paymentInstructions.trim(),
  });
  return {
    bankName: saved.bankName,
    accountNumber: saved.accountNumber,
    accountHolder: saved.accountHolder,
    paymentInstructions: saved.paymentInstructions,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function getTenantBillingSummary(userId: string) {
  const [user, config, invoices] = await Promise.all([
    findUserById(userId),
    getBillingConfig(),
    listInvoicesByUser(userId),
  ]);
  if (!user) throw new NotFoundError('Akun pengguna tidak ditemukan.');

  const sub = computeSubscriptionMeta({
    role: user.role,
    isActive: user.isActive,
    subscriptionExpiresAt: user.subscriptionExpiresAt,
  });

  return {
    subscription: {
      role: sub.role,
      isActive: user.isActive,
      monthlyPriceIdr: user.monthlyPriceIdr,
      subscriptionExpiresAt: user.subscriptionExpiresAt
        ? user.subscriptionExpiresAt.toISOString()
        : null,
      subscriptionStatus: sub.subscriptionStatus,
      daysRemaining: sub.daysRemaining,
    },
    billingConfig: config,
    invoices: invoices.map((inv) => toInvoiceDto(inv)),
  };
}

export async function submitRenewalInvoice(
  userId: string,
  input: {
    months: number;
    paymentNote: string;
    proofImageData?: string | null | undefined;
  },
): Promise<SubscriptionInvoiceDto> {
  const user = await findUserById(userId);
  if (!user || user.role !== 'tenant') {
    throw new NotFoundError('Akun tenant tidak ditemukan.');
  }

  let storedProofRef: string | null = null;
  if (input.proofImageData) {
    const maxBytes = Math.min(serverEnv.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024, 950_000);
    const decoded = decodeValidatedImageDataUrl(input.proofImageData, {
      maxBytes,
      allowGif: false,
    });
    if (!decoded) {
      throw new ValidationError(
        'Bukti transfer harus berupa file gambar PNG, JPG, atau WebP yang valid (maks ~900 KB).',
      );
    }
    const ext = imageMimeToExtension(decoded.mimeType);
    const relativePath = `billing-proofs/${userId}/${randomUUID()}.${ext}`;
    const savedRel = await saveLocalBuffer(relativePath, decoded.buffer);
    storedProofRef = `${STORAGE_REF_PREFIX}${savedRel}`;
  }

  const unitPriceIdr = Math.max(0, user.monthlyPriceIdr);
  const totalAmountIdr = unitPriceIdr * input.months;

  const created = await insertSubscriptionInvoice({
    userId,
    months: input.months,
    unitPriceIdr,
    totalAmountIdr,
    paymentNote: input.paymentNote.trim(),
    proofImageData: storedProofRef,
  });

  return toInvoiceDto(created, undefined, 'tenant');
}

export async function listInvoicesForAdmin(): Promise<SubscriptionInvoiceDto[]> {
  const rows = await listAllInvoicesWithUser();
  return rows.map((r) =>
    toInvoiceDto(r.invoice, { userEmail: r.userEmail, userFullName: r.userFullName }, 'admin'),
  );
}

async function readInvoiceProofBuffer(
  proofRef: string | null,
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!proofRef) {
    throw new NotFoundError('Bukti transfer tidak tersedia pada tagihan ini.');
  }
  if (proofRef.startsWith(STORAGE_REF_PREFIX)) {
    const relPath = proofRef.slice(STORAGE_REF_PREFIX.length);
    const buffer = await readLocalBuffer(relPath).catch(() => null);
    if (!buffer) {
      throw new NotFoundError('File bukti transfer tidak ditemukan di penyimpanan.');
    }
    const mimeType = detectImageMimeFromMagicBytes(buffer) ?? 'application/octet-stream';
    return { buffer, mimeType };
  }

  const legacyDecoded = decodeValidatedImageDataUrl(proofRef, {
    maxBytes: 2_000_000,
    allowGif: false,
  });
  if (!legacyDecoded) {
    throw new NotFoundError('Data bukti transfer tidak valid.');
  }
  return legacyDecoded;
}

export async function getBillingInvoiceProof(
  userId: string,
  invoiceId: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const invoice = await findInvoiceById(invoiceId);
  if (!invoice || invoice.userId !== userId) {
    throw new NotFoundError('Tagihan langganan tidak ditemukan.');
  }
  return readInvoiceProofBuffer(invoice.proofImageData);
}

export async function getAdminInvoiceProof(
  invoiceId: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const invoice = await findInvoiceById(invoiceId);
  if (!invoice) {
    throw new NotFoundError('Tagihan langganan tidak ditemukan.');
  }
  return readInvoiceProofBuffer(invoice.proofImageData);
}

export async function reviewInvoiceByAdmin(
  adminUserId: string,
  invoiceId: string,
  input: { decision: 'approved' | 'rejected'; reviewedNote: string },
): Promise<SubscriptionInvoiceDto> {
  const result = await getDb().transaction(async (tx) => {
    const invoice = await findInvoiceById(invoiceId, tx);
    if (!invoice) throw new NotFoundError('Tagihan langganan tidak ditemukan.');
    if (invoice.status !== 'pending') {
      throw new ConflictError('Tagihan ini sudah pernah diproses sebelumnya.');
    }

    if (input.decision === 'rejected') {
      const rejected = await updateInvoiceRecord(
        invoiceId,
        {
          status: 'rejected',
          reviewedByUserId: adminUserId,
          reviewedNote: input.reviewedNote.trim() || 'Ditolak oleh vendor.',
        },
        tx,
      );
      if (!rejected) throw new NotFoundError('Tagihan gagal diperbarui.');
      return { invoice: rejected, targetUserId: invoice.userId };
    }

    const tenant = await findTenantById(invoice.userId, tx);
    if (!tenant) throw new NotFoundError('Akun tenant untuk tagihan ini tidak ditemukan.');

    const now = new Date();
    const baseDate =
      tenant.subscriptionExpiresAt && tenant.subscriptionExpiresAt.getTime() > now.getTime()
        ? tenant.subscriptionExpiresAt
        : now;
    const periodEndAt = addCalendarMonths(baseDate, invoice.months);

    await updateTenantUserRecord(
      tenant.id,
      {
        subscriptionExpiresAt: periodEndAt,
        isActive: true,
      },
      tx,
    );

    const approved = await updateInvoiceRecord(
      invoiceId,
      {
        status: 'approved',
        reviewedByUserId: adminUserId,
        reviewedNote:
          input.reviewedNote.trim() || 'Pembayaran terverifikasi, langganan diperpanjang.',
        periodStartAt: baseDate,
        periodEndAt,
      },
      tx,
    );
    if (!approved) throw new NotFoundError('Tagihan gagal diperbarui.');
    return { invoice: approved, targetUserId: tenant.id };
  });

  await invalidateUserSessionCaches(result.targetUserId);
  return toInvoiceDto(result.invoice, undefined, 'admin');
}
