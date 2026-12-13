import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { ValidationError } from '../common/errors.js';
import { detectImageMimeFromMagicBytes } from '../common/image-security.js';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

interface ResolvedEndpoint {
  readonly url: URL;
  readonly address: string;
  readonly family: 4 | 6;
}

export function isPrivateIp(ip: string): boolean {
  let clean = ip.trim().toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);
  if (clean.startsWith('::ffff:')) clean = clean.slice(7);

  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b, c] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (version === 6) {
    if (clean === '::1' || clean === '::' || clean.startsWith('::ffff:')) return true;
    // IPv4-compatible IPv6 (::a.b.c.d)
    if (clean.startsWith('::') && clean.includes('.')) return true;
    // Link-local fe80::/10 (fe80..febf), unique local fc00::/7, multicast ff00::/8
    if (
      /^fe[89ab]/i.test(clean) ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('ff')
    ) {
      return true;
    }
    // Discard-only 100::/64, documentation 2001:db8::/32, Teredo 2001::/32, 6to4 2002::/16
    if (
      clean.startsWith('100:') ||
      clean.startsWith('2001:db8:') ||
      clean === '2001::' ||
      clean.startsWith('2001:0:') ||
      clean.startsWith('2002:')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

async function assertPublicUrl(rawUrl: string): Promise<ResolvedEndpoint> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ValidationError('Format URL gambar tidak valid.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ValidationError('URL gambar harus menggunakan http:// atau https://.');
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError('URL dengan kredensial tidak diizinkan.');
  }

  const allowedPort = parsed.protocol === 'https:' ? '443' : '80';
  if (parsed.port && parsed.port !== allowedPort) {
    throw new ValidationError('Hanya port standar HTTP/HTTPS (80/443) yang diizinkan.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.arpa')
  ) {
    throw new ValidationError('URL lokal atau privat tidak diizinkan.');
  }

  const ipVer = net.isIP(hostname);
  if (ipVer !== 0) {
    if (isPrivateIp(hostname)) {
      throw new ValidationError('Alamat IP privat tidak diizinkan.');
    }
    return { url: parsed, address: hostname, family: ipVer as 4 | 6 };
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0 || records.some((r) => isPrivateIp(r.address))) {
    throw new ValidationError('Domain mengarah ke alamat jaringan yang tidak diizinkan.');
  }

  const pinned = records[0];
  if (!pinned || (pinned.family !== 4 && pinned.family !== 6)) {
    throw new ValidationError('Resolusi DNS domain tidak valid.');
  }

  return {
    url: parsed,
    address: pinned.address,
    family: pinned.family as 4 | 6,
  };
}

function pinnedHttpGet(
  endpoint: ResolvedEndpoint,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const isHttps = endpoint.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const req = transport.request(
      endpoint.url,
      {
        method: 'GET',
        timeout: 8000,
        headers: {
          Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
          'User-Agent': 'SmartHomeAI-AvatarFetcher/1.0',
        },
        lookup: (_hostname, _options, callback) => {
          callback(null, endpoint.address, endpoint.family);
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, headers: res.headers, body: Buffer.alloc(0) });
          return;
        }

        const contentLength = Number(res.headers['content-length'] ?? '0');
        if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
          res.destroy();
          reject(new ValidationError('Ukuran gambar maksimal 4 MB.'));
          return;
        }

        const chunks: Buffer[] = [];
        let receivedBytes = 0;

        res.on('data', (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_IMAGE_BYTES) {
            res.destroy();
            reject(new ValidationError('Ukuran gambar melebihi batas maksimal 4 MB.'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          resolve({ status, headers: res.headers, body: Buffer.concat(chunks) });
        });

        res.on('error', (err) => {
          reject(err);
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new ValidationError('Waktu unduh gambar habis (timeout).'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.end();
  });
}

async function fetchImageFollowingSafeRedirects(
  initialUrl: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  let current = initialUrl;
  for (let hop = 0; hop < 3; hop++) {
    const endpoint = await assertPublicUrl(current);
    const res = await pinnedHttpGet(endpoint);

    if (res.status >= 300 && res.status < 400) {
      const rawLoc = res.headers.location;
      const loc = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
      if (!loc) throw new ValidationError('Redirect gambar tidak memiliki tujuan.');
      current = new URL(loc, endpoint.url).toString();
      continue;
    }

    return res;
  }

  throw new ValidationError('Terlalu banyak redirect pada URL gambar.');
}

export async function fetchSafeAvatarDataUrl(rawUrl: string): Promise<string> {
  const upstream = await fetchImageFollowingSafeRedirects(rawUrl);
  if (upstream.status < 200 || upstream.status >= 300) {
    throw new ValidationError(`Gagal mengunduh gambar (HTTP ${String(upstream.status)}).`);
  }

  const rawContentType = upstream.headers['content-type'];
  const headerMime = (Array.isArray(rawContentType) ? rawContentType[0] : (rawContentType ?? ''))
    .split(';')[0]
    ?.trim()
    .toLowerCase();

  if (!headerMime || !ALLOWED_MIME.has(headerMime)) {
    throw new ValidationError(
      'URL harus berupa gambar PNG, JPG, WebP, atau GIF (SVG tidak diizinkan).',
    );
  }

  if (upstream.body.byteLength === 0 || upstream.body.byteLength > MAX_IMAGE_BYTES) {
    throw new ValidationError('Ukuran gambar tidak valid atau melebihi 4 MB.');
  }

  const detectedMime = detectImageMimeFromMagicBytes(upstream.body);
  if (!detectedMime) {
    throw new ValidationError('Konten file bukan gambar PNG, JPG, WebP, atau GIF yang valid.');
  }

  const base64 = upstream.body.toString('base64');
  return `data:${detectedMime};base64,${base64}`;
}
