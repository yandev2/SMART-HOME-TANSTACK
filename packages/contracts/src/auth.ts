import { z } from 'zod';

export const USER_ROLES = ['superadmin', 'tenant'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const SUBSCRIPTION_STATUSES = [
  'unlimited',
  'active',
  'expiring_soon',
  'expired',
  'inactive',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid').max(160),
  password: z.string().min(6, 'Password minimal 6 karakter').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter').max(120),
    email: z.string().trim().email('Format email tidak valid').max(160),
    currentPassword: z.string().max(128).optional(),
    newPassword: z
      .string()
      .min(6, 'Password baru minimal 6 karakter')
      .max(128)
      .optional()
      .or(z.literal('')),
  })
  .superRefine((val, ctx) => {
    if (val.newPassword && val.newPassword.length > 0 && !val.currentPassword?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['currentPassword'],
        message: 'Masukkan password saat ini untuk mengganti password.',
      });
    }
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface AuthUserDto {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly subscriptionExpiresAt: string | null;
  readonly monthlyPriceIdr: number;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly daysRemaining: number | null;
  readonly createdAt: string;
}
