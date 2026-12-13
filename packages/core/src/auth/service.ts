import crypto from 'node:crypto';
import type {
  AuthUserDto,
  LoginInput,
  SubscriptionStatus,
  UpdateProfileInput,
  UserRole,
} from '@repo/contracts';
import { serverEnv } from '@repo/env/server';
import { cacheService } from '../cache/redis-cache.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../common/errors.js';
import {
  deleteExpiredSessions,
  deleteSessionByTokenHash,
  deleteUserSessions,
  findUserByEmail,
  findUserById,
  findValidSessionByTokenHash,
  insertSession,
  listSessionTokenHashesByUser,
  updateUserProfileRecord,
} from './dal.js';
import { hashPassword, verifyPassword } from './password.js';

export interface SessionContext {
  readonly user: AuthUserDto;
  readonly sessionId: string;
}

function hashSessionToken(rawToken: string): string {
  return crypto
    .createHash('sha256')
    .update(`session:${serverEnv.AUTH_SECRET}:${rawToken}`)
    .digest('hex');
}

function sessionCacheKey(tokenHash: string): string {
  return `sess:${tokenHash}`;
}

export function normalizeUserRole(role: string): UserRole {
  return role === 'superadmin' ? 'superadmin' : 'tenant';
}

export function computeSubscriptionMeta(params: {
  role: string;
  isActive: boolean;
  subscriptionExpiresAt: Date | null;
}): {
  role: UserRole;
  subscriptionStatus: SubscriptionStatus;
  daysRemaining: number | null;
} {
  const role = normalizeUserRole(params.role);
  if (role === 'superadmin') {
    return { role, subscriptionStatus: 'unlimited', daysRemaining: null };
  }
  if (!params.isActive) {
    return { role, subscriptionStatus: 'inactive', daysRemaining: 0 };
  }
  if (!params.subscriptionExpiresAt) {
    return { role, subscriptionStatus: 'expired', daysRemaining: 0 };
  }
  const diffMs = params.subscriptionExpiresAt.getTime() - Date.now();
  if (diffMs <= 0) {
    return { role, subscriptionStatus: 'expired', daysRemaining: 0 };
  }
  const daysRemaining = Math.ceil(diffMs / 86_400_000);
  return {
    role,
    subscriptionStatus: daysRemaining <= 5 ? 'expiring_soon' : 'active',
    daysRemaining,
  };
}

export function toAuthUserDto(row: {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  subscriptionExpiresAt: Date | null;
  monthlyPriceIdr: number;
  createdAt: Date;
}): AuthUserDto {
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
    createdAt: row.createdAt.toISOString(),
  };
}

export async function invalidateUserSessionCaches(userId: string): Promise<void> {
  const rows = await listSessionTokenHashesByUser(userId);
  await Promise.all(rows.map((r) => cacheService.del(sessionCacheKey(r.tokenHash))));
}

export async function revokeAllUserSessions(userId: string, keepSessionId?: string): Promise<void> {
  await invalidateUserSessionCaches(userId);
  await deleteUserSessions(userId, keepSessionId);
}

async function maybePurgeExpiredSessions(): Promise<void> {
  const acquired = await cacheService.acquireLock('auth:sessions:purge-lock', 3600);
  if (!acquired) return;
  await deleteExpiredSessions().catch(() => undefined);
}

export async function loginUser(
  input: LoginInput,
  meta: { userAgent: string | null; ipAddress: string | null },
): Promise<{ user: AuthUserDto; rawToken: string; expiresAt: Date }> {
  const user = await findUserByEmail(input.email);
  if (!user) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Email atau password salah.');
  }

  if (!user.isActive) {
    throw new ForbiddenError('Akun Anda sedang dinonaktifkan oleh administrator.');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + serverEnv.SESSION_TTL_SECONDS * 1000);

  const session = await insertSession({
    userId: user.id,
    tokenHash,
    expiresAt,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  void maybePurgeExpiredSessions();

  const userDto = toAuthUserDto(user);

  if (!session) throw new Error('Gagal membuat sesi.');
  await cacheService.setJson(
    sessionCacheKey(tokenHash),
    { user: userDto, sessionId: session.id },
    Math.min(300, serverEnv.SESSION_TTL_SECONDS),
  );

  return { user: userDto, rawToken, expiresAt };
}

export async function authenticateSessionToken(rawToken: string): Promise<SessionContext | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashSessionToken(rawToken);

  const cached = await cacheService.getJson<SessionContext>(sessionCacheKey(tokenHash));
  if (cached) {
    // Re-evaluate expiry locally if tenant subscription expired while cached
    if (
      cached.user.role !== 'superadmin' &&
      cached.user.subscriptionExpiresAt &&
      new Date(cached.user.subscriptionExpiresAt).getTime() <= Date.now() &&
      cached.user.subscriptionStatus !== 'expired'
    ) {
      await cacheService.del(sessionCacheKey(tokenHash));
    } else {
      return cached;
    }
  }

  const row = await findValidSessionByTokenHash(tokenHash);
  if (!row || !row.isActive) return null;

  const ctx: SessionContext = {
    sessionId: row.sessionId,
    user: toAuthUserDto({
      id: row.userId,
      email: row.email,
      fullName: row.fullName,
      role: row.role,
      isActive: row.isActive,
      subscriptionExpiresAt: row.subscriptionExpiresAt,
      monthlyPriceIdr: row.monthlyPriceIdr,
      createdAt: row.createdAt,
    }),
  };

  const remainingSec = Math.max(10, Math.floor((row.expiresAt.getTime() - Date.now()) / 1000));
  await cacheService.setJson(sessionCacheKey(tokenHash), ctx, Math.min(300, remainingSec));
  return ctx;
}

export async function logoutSessionToken(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await cacheService.del(sessionCacheKey(tokenHash));
  await deleteSessionByTokenHash(tokenHash);
}

export async function updateMyProfile(
  userId: string,
  input: UpdateProfileInput,
  currentSessionId?: string,
): Promise<AuthUserDto> {
  const existing = await findUserById(userId);
  if (!existing) {
    throw new NotFoundError('Akun tidak ditemukan.');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  if (normalizedEmail !== existing.email) {
    const duplicate = await findUserByEmail(normalizedEmail);
    if (duplicate && duplicate.id !== userId) {
      throw new ConflictError('Email sudah digunakan oleh akun lain.');
    }
  }

  let passwordHash: string | undefined;
  const nextPassword = input.newPassword?.trim() ?? '';
  if (nextPassword.length > 0) {
    if (!input.currentPassword) {
      throw new ValidationError('Masukkan password saat ini untuk mengganti password.');
    }
    const validCurrent = await verifyPassword(input.currentPassword, existing.passwordHash);
    if (!validCurrent) {
      throw new ValidationError('Password saat ini tidak sesuai.');
    }
    passwordHash = await hashPassword(nextPassword);
  }

  const updated = await updateUserProfileRecord(userId, {
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    ...(passwordHash ? { passwordHash } : {}),
  });
  if (!updated) {
    throw new NotFoundError('Akun tidak ditemukan.');
  }

  if (passwordHash) {
    await revokeAllUserSessions(userId, currentSessionId);
  } else {
    await invalidateUserSessionCaches(userId);
  }
  return toAuthUserDto(updated);
}
