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
