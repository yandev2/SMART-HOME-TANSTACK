/* global process, setTimeout, URL, Headers, Request */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { getServerEnv } from '@repo/env/server';
import serverEntry from './dist/server/server.js';

const ROOT_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)));
const CLIENT_DIR = resolve(ROOT_DIR, 'dist/client');

const MIME_TYPES = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function logJson(level, msg, extra = {}) {
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    service: 'web',
    msg,
    ...extra,
  });
  process.stdout.write(`${line}\n`);
}

async function tryServeStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return false;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  if (decodedPath === '/' || decodedPath.includes('\0')) {
    return false;
  }

  const candidate = resolve(CLIENT_DIR, `.${decodedPath}`);
  if (!candidate.startsWith(`${CLIENT_DIR}${sep}`)) {
    return false;
  }

  try {
    const info = await stat(candidate);
    if (!info.isFile()) {
      return false;
    }

    const ext = extname(candidate).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const isImmutableAsset = decodedPath.startsWith('/assets/');

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(info.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Cache-Control',
      isImmutableAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    );

    if (req.method === 'HEAD') {
      res.end();
      return true;
    }

    await new Promise((resolveStream, rejectStream) => {
      const stream = createReadStream(candidate);
      stream.on('error', rejectStream);
      stream.on('end', resolveStream);
      stream.pipe(res);
    });
    return true;
  } catch {
    return false;
  }
}

function isLoopbackAddress(addr) {
  if (!addr) return false;
  const clean = addr.trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

function isValidHostHeader(host) {
  return typeof host === 'string' && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host);
}

const env = getServerEnv();
const port = env.WEB_PORT;
const host = '0.0.0.0';
const allowedHosts = new Set(
  env.CORS_ALLOWED_ORIGINS.split(',')
    .map((o) => {
      try {
        return new URL(o.trim()).host.toLowerCase();
      } catch {
        return '';
      }
    })
    .filter(Boolean),
);
const connectSrcExtras = env.CORS_ALLOWED_ORIGINS.split(',')
  .map((o) => {
    try {
      return new URL(o.trim()).origin;
    } catch {
      return '';
    }
  })
  .filter(Boolean);

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  `connect-src 'self'${connectSrcExtras.length > 0 ? ` ${connectSrcExtras.join(' ')}` : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function setWebSecurityHeaders(res, isHttps) {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), microphone=(self)');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function buildRequestUrl(req) {
  const fromLocalProxy = isLoopbackAddress(req.socket?.remoteAddress);
  const protoHeader = fromLocalProxy ? req.headers['x-forwarded-proto'] : undefined;
  const rawProto =
    typeof protoHeader === 'string' && protoHeader.length > 0
      ? protoHeader.split(',')[0].trim().toLowerCase()
      : 'http';
  const proto = rawProto === 'https' ? 'https' : 'http';

  const forwardedHost = fromLocalProxy ? req.headers['x-forwarded-host'] : undefined;
  const rawHost = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host || '';
  const candidateHost = String(rawHost).split(',')[0].trim();

  let safeHost = `127.0.0.1:${String(port)}`;
  if (isValidHostHeader(candidateHost)) {
    if (
      allowedHosts.size === 0 ||
      allowedHosts.has(candidateHost.toLowerCase()) ||
      fromLocalProxy
    ) {
      safeHost = candidateHost;
    }
  }

  return new URL(req.url || '/', `${proto}://${safeHost}`);
}

const httpServer = createServer(async (req, res) => {
  try {
    const url = buildRequestUrl(req);

    if (url.pathname === '/health/live') {
      const payload = JSON.stringify({
        status: 'ok',
        service: 'smart-home-web',
        timestamp: new Date().toISOString(),
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(payload);
      return;
    }

    if (await tryServeStatic(req, res, url.pathname)) {
      return;
    }

    setWebSecurityHeaders(res, url.protocol === 'https:');

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const v of value) headers.append(key, v);
      } else {
        headers.set(key, value);
      }
    }

    const method = req.method || 'GET';
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const requestInit = {
      method,
      headers,
      ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
    };

    const webRequest = new Request(url.toString(), requestInit);
    const webResponse = await serverEntry.fetch(webRequest);

    res.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') {
        const existing = res.getHeader('Set-Cookie');
        if (Array.isArray(existing)) {
          res.setHeader('Set-Cookie', [...existing, value]);
        } else if (typeof existing === 'string') {
          res.setHeader('Set-Cookie', [existing, value]);
        } else {
          res.setHeader('Set-Cookie', [value]);
        }
      } else {
        res.setHeader(key, value);
      }
    });

    if (!webResponse.body || method === 'HEAD') {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(webResponse.body);
    await new Promise((resolvePipe, rejectPipe) => {
      nodeStream.on('error', rejectPipe);
      nodeStream.on('end', resolvePipe);
      nodeStream.pipe(res);
    });
  } catch (err) {
    logJson('error', 'Unhandled SSR request error', {
      url: req.url,
      error: err instanceof Error ? err.message : String(err),
    });
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Internal Server Error');
    } else {
      res.end();
    }
  }
});

httpServer.headersTimeout = 15_000;
httpServer.requestTimeout = 60_000;
httpServer.keepAliveTimeout = 65_000;
httpServer.maxHeadersCount = 100;

httpServer.listen(port, host, () => {
  logJson('info', 'Smart Home Web SSR server started', {
    host,
    port,
    clientDir: join(CLIENT_DIR),
  });
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logJson('info', 'Graceful shutdown initiated', { signal });
  httpServer.close(() => {
    logJson('info', 'HTTP server closed cleanly');
    process.exit(0);
  });
  setTimeout(() => {
    logJson('warn', 'Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
