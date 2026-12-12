import crypto from 'node:crypto';
import { MAX_API_KEYS_PER_USER } from '@repo/contracts';
import { serverEnv } from '@repo/env/server';

const ALGORITHM = 'aes-256-gcm';
const ENCRYPTED_PREFIX = 'enc:v1:';
const POOL_ENVELOPE_PREFIX = 'pool:v1:';

export interface StoredApiKeyEntry {
  readonly id: string;
  readonly label: string;
  readonly encryptedKey: string;
  readonly maskedKey: string;
  readonly fingerprint: string;
  readonly addedAt: string;
}

export interface DecryptedApiKeyEntry {
  readonly id: string;
  readonly label: string;
  readonly apiKey: string;
  readonly maskedKey: string;
  readonly addedAt: string;
}

function getEncryptionKey(): Buffer {
  return crypto
    .createHash('sha256')
    .update(`smart-home-ai-key-wrap:${serverEnv.APP_ENCRYPTION_KEY}`)
    .digest();
}

export function encryptSecret(plainText: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(storedValue: string): string {
  if (!storedValue.startsWith(ENCRYPTED_PREFIX)) {
    throw new Error('Format kunci terenkripsi tidak dikenali.');
  }
  const payload = storedValue.slice(ENCRYPTED_PREFIX.length);
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Payload kunci terenkripsi rusak.');
  }
  const [ivB64, tagB64, dataB64] = parts as [string, string, string];
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 10) return '••••••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

export function hashApiKeyFingerprint(apiKey: string, userId: string): string {
  return crypto
    .createHash('sha256')
    .update(`gemini-key-fp:${userId}:${apiKey.trim()}`)
    .digest('hex');
}

export function parseStoredApiKeys(
  rawColumn: string | null | undefined,
  keyHint?: string | null,
  userId = '',
): StoredApiKeyEntry[] {
  const raw = rawColumn?.trim();
  if (!raw) return [];

  if (raw.startsWith(POOL_ENVELOPE_PREFIX)) {
    try {
      const json = raw.slice(POOL_ENVELOPE_PREFIX.length);
      const parsed = JSON.parse(json) as { entries?: unknown[] };
      if (!Array.isArray(parsed?.entries)) return [];
      const result: StoredApiKeyEntry[] = [];
      for (const item of parsed.entries) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const id = typeof obj.id === 'string' && obj.id ? obj.id : '';
        const label = typeof obj.label === 'string' && obj.label ? obj.label : 'Token';
        const encryptedKey =
          typeof obj.encryptedKey === 'string' && obj.encryptedKey.startsWith(ENCRYPTED_PREFIX)
            ? obj.encryptedKey
            : '';
        const maskedKey = typeof obj.maskedKey === 'string' ? obj.maskedKey : '••••••••';
        const fingerprint = typeof obj.fingerprint === 'string' ? obj.fingerprint : '';
        const addedAt = typeof obj.addedAt === 'string' ? obj.addedAt : new Date().toISOString();
        if (id && encryptedKey) {
          result.push({ id, label, encryptedKey, maskedKey, fingerprint, addedAt });
        }
      }
      return result.slice(0, MAX_API_KEYS_PER_USER);
    } catch {
      return [];
    }
  }

  if (raw.startsWith(ENCRYPTED_PREFIX)) {
    let fingerprint = '';
    try {
      const plain = decryptSecret(raw);
      fingerprint = userId ? hashApiKeyFingerprint(plain, userId) : '';
    } catch {
      // ignore
    }
    return [
      {
        id: 'legacy_primary',
        label: 'Token Utama #1',
        encryptedKey: raw,
        maskedKey: keyHint || 'AIza••••••',
        fingerprint,
        addedAt: new Date(0).toISOString(),
      },
    ];
  }

  return [];
}

export function serializeStoredApiKeys(entries: readonly StoredApiKeyEntry[]): {
  encryptedPayload: string | null;
  summaryHint: string | null;
} {
  const trimmed = entries.slice(0, MAX_API_KEYS_PER_USER);
  if (trimmed.length === 0) {
    return { encryptedPayload: null, summaryHint: null };
  }
  const encryptedPayload = `${POOL_ENVELOPE_PREFIX}${JSON.stringify({ v: 1, entries: trimmed })}`;
  const first = trimmed[0];
  if (!first) return { encryptedPayload: null, summaryHint: null };
  const summaryHint =
    trimmed.length === 1
      ? first.maskedKey
      : `${first.maskedKey} (+${String(trimmed.length - 1)} cadangan)`;
  return { encryptedPayload, summaryHint };
}

export function decryptStoredApiKeys(
  rawColumn: string | null | undefined,
  keyHint?: string | null,
  userId = '',
): DecryptedApiKeyEntry[] {
  const entries = parseStoredApiKeys(rawColumn, keyHint, userId);
  const decrypted: DecryptedApiKeyEntry[] = [];
  for (const entry of entries) {
    try {
      const plain = decryptSecret(entry.encryptedKey).trim();
      if (plain) {
        decrypted.push({
          id: entry.id,
          label: entry.label,
          apiKey: plain,
          maskedKey: entry.maskedKey,
          addedAt: entry.addedAt,
        });
      }
    } catch {
      // skip invalid entry
    }
  }
  return decrypted;
}
