import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AuthUserDto } from '@repo/contracts';
import { authenticateSessionToken, ForbiddenError, UnauthorizedError } from '@repo/core';

export const SESSION_COOKIE_NAME = 'sh_session';

export type AppEnv = {
  Variables: {
    user: AuthUserDto;
    sessionId: string;
    rawToken: string;
  };
};

export async function requireAuth(c: Context<AppEnv>, next: Next) {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    throw new UnauthorizedError();
  }
  const ctx = await authenticateSessionToken(token);
  if (!ctx) {
    throw new UnauthorizedError('Sesi tidak valid atau telah berakhir.');
  }
  c.set('user', ctx.user);
  c.set('sessionId', ctx.sessionId);
  c.set('rawToken', token);
  await next();
}

export async function requireSuperadmin(c: Context<AppEnv>, next: Next) {
  const user = c.get('user');
  if (user.role !== 'superadmin') {
    throw new ForbiddenError('Akses ditolak. Fitur ini khusus Superadmin / Vendor.');
  }
  await next();
}

export async function requireTenantOnly(c: Context<AppEnv>, next: Next) {
  const user = c.get('user');
  if (user.role === 'superadmin') {
    throw new ForbiddenError('Menu Billing hanya untuk akun pelanggan (non-superadmin).');
  }
  await next();
}

export async function requireActiveSubscription(c: Context<AppEnv>, next: Next) {
  const user = c.get('user');
  if (user.role === 'superadmin') {
    await next();
    return;
  }
  if (
    !user.isActive ||
    user.subscriptionStatus === 'expired' ||
    user.subscriptionStatus === 'inactive'
  ) {
    throw new ForbiddenError(
      'Masa langganan akun Anda telah habis. Silakan perpanjang melalui menu Billing.',
    );
  }
  await next();
}
