import net from 'node:net';
import type { Context, Next } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { ForbiddenError, ValidationError } from '@repo/core';
import { serverEnv } from '@repo/env/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isLoopbackIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

function normalizeCandidateIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  const stripped = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  return net.isIP(stripped) !== 0 ? trimmed : null;
}

export function extractTrustedClientIp(c: Context): string {
  let socketIp: string | null = null;
  try {
    const info = getConnInfo(c);
    socketIp = normalizeCandidateIp(info.remote.address);
  } catch {
    // app.request() in unit tests does not bind Node incoming socket
  }

  // Only trust reverse-proxy headers when connection arrives from local loopback Nginx
  if (socketIp && !isLoopbackIp(socketIp)) {
    return socketIp;
  }

  const realIp = normalizeCandidateIp(c.req.header('x-real-ip'));
  if (realIp) return realIp;

  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((s) => normalizeCandidateIp(s))
      .filter((s): s is string => s !== null);
    // Rightmost entry is appended by our local reverse proxy
    const proxyAppended = parts[parts.length - 1];
    if (proxyAppended) return proxyAppended;
  }

  return socketIp ?? 'unknown';
}

export function requireUuidParam(c: Context, name = 'id'): string {
  const value = c.req.param(name)?.trim() ?? '';
  if (!UUID_REGEX.test(value)) {
    throw new ValidationError(`Parameter ${name} tidak valid (harus format UUID).`);
  }
  return value;
}

export function enforceMutationOrigin(allowedOrigins: readonly string[]) {
  const allowedSet = new Set(
    allowedOrigins
      .map((o) => {
        try {
          return new URL(o).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean),
  );

  return async (c: Context, next: Next) => {
    if (!MUTATION_METHODS.has(c.req.method)) {
      await next();
      return;
    }

    // IoT hardware routes authenticate via x-device-token (not browser session cookies)
    if (c.req.path.startsWith('/api/iot')) {
      await next();
      return;
    }

    const originHeader = c.req.header('origin')?.trim();
    const refererHeader = c.req.header('referer')?.trim();
    const hostHeader = c.req.header('host')?.trim();

    let requestOrigin: string | null = null;
    if (originHeader) {
      if (originHeader === 'null') {
        throw new ForbiddenError('Origin null tidak diizinkan.');
      }
      try {
        requestOrigin = new URL(originHeader).origin;
      } catch {
        throw new ForbiddenError('Header Origin tidak valid.');
      }
    } else if (refererHeader) {
      try {
        requestOrigin = new URL(refererHeader).origin;
      } catch {
        throw new ForbiddenError('Header Referer tidak valid.');
      }
    }

    if (requestOrigin) {
      let matchesSameHost = false;
      if (hostHeader) {
        try {
          matchesSameHost = new URL(requestOrigin).host === hostHeader;
        } catch {
          matchesSameHost = false;
        }
      }

      const matchesAllowed = allowedSet.has(requestOrigin);
      const isDevLocal =
        serverEnv.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestOrigin);

      if (!matchesSameHost && !matchesAllowed && !isDevLocal) {
        throw new ForbiddenError('Permintaan lintas-origin tidak diizinkan.');
      }
    }

    await next();
  };
}
