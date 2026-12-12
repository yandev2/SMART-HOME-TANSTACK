import { z } from 'zod';
import type { SubscriptionStatus, UserRole } from './auth.js';

export const INVOICE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const RENEWAL_MONTH_OPTIONS = [1, 3, 6, 12] as const;

export const adminCreateTenantSchema = z.object({
  email: z.string().trim().email('Format email tidak valid').max(160),
  password: z.string().min(6, 'Password minimal 6 karakter').max(128),
  fullName: z.string().trim().min(1, 'Nama lengkap wajib diisi').max(80),
  monthlyPriceIdr: z.coerce
    .number()
    .int()
    .min(0, 'Harga langganan minimal Rp 0')
    .max(100_000_000)
    .default(100_000),
  subscriptionExpiresAt: z.string().trim().min(1, 'Tanggal masa langganan wajib diisi'),
  isActive: z.boolean().default(true),
});

export const adminUpdateTenantSchema = z.object({
  fullName: z.string().trim().min(1).max(80).optional(),
  password: z.string().min(6, 'Password minimal 6 karakter').max(128).optional(),
  monthlyPriceIdr: z.coerce.number().int().min(0).max(100_000_000).optional(),
  subscriptionExpiresAt: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
});

export const billingRenewSchema = z.object({
  months: z.coerce
    .number()
    .int()
    .refine((m) => m === 1 || m === 3 || m === 6 || m === 12, {
      message: 'Durasi perpanjangan harus 1, 3, 6, atau 12 bulan.',
    }),
  paymentNote: z.string().trim().min(1, 'Catatan atau referensi transfer wajib diisi').max(300),
  proofImageData: z
    .string()
    .trim()
    .max(1_200_000, 'Ukuran gambar bukti transfer terlalu besar (maks ~900KB)')
    .nullable()
    .optional(),
});

export const adminReviewInvoiceSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewedNote: z.string().trim().max(300).default(''),
});

export const updateBillingConfigSchema = z.object({
  bankName: z.string().trim().min(1, 'Nama bank wajib diisi').max(60),
  accountNumber: z.string().trim().min(3, 'Nomor rekening wajib diisi').max(60),
  accountHolder: z.string().trim().min(1, 'Atas nama rekening wajib diisi').max(80),
  paymentInstructions: z.string().trim().min(1, 'Instruksi pembayaran wajib diisi').max(500),
});

export interface TenantSummaryDto {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly subscriptionExpiresAt: string | null;
  readonly monthlyPriceIdr: number;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly daysRemaining: number | null;
  readonly deviceCount: number;
  readonly wledCount: number;
  readonly createdAt: string;
}

export interface BillingConfigDto {
  readonly bankName: string;
  readonly accountNumber: string;
  readonly accountHolder: string;
  readonly paymentInstructions: string;
  readonly updatedAt: string;
}

export interface SubscriptionInvoiceDto {
  readonly id: string;
  readonly userId: string;
  readonly userEmail?: string | undefined;
  readonly userFullName?: string | undefined;
  readonly months: number;
  readonly unitPriceIdr: number;
  readonly totalAmountIdr: number;
  readonly paymentNote: string;
  readonly proofImageData: string | null;
  readonly status: InvoiceStatus;
  readonly reviewedNote: string | null;
  readonly periodStartAt: string | null;
  readonly periodEndAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
