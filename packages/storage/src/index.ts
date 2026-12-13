import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { serverEnv } from '@repo/env/server';

function resolveSafeStoragePath(relativePath: string): { safeRel: string; fullPath: string } {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.includes('\0') || normalized.split('/').includes('..')) {
    throw new Error('Invalid storage path');
  }
  const rootDir = resolve(serverEnv.STORAGE_LOCAL_ROOT);
  const fullPath = resolve(rootDir, normalized);
  if (!fullPath.startsWith(`${rootDir}${sep}`)) {
    throw new Error('Storage path escapes root directory');
  }
  return { safeRel: normalized, fullPath };
}

export async function saveLocalBuffer(relativePath: string, data: Uint8Array): Promise<string> {
  const { safeRel, fullPath } = resolveSafeStoragePath(relativePath);
  await mkdir(dirname(fullPath), { recursive: true });
  await writeFile(fullPath, data);
  return safeRel;
}

export async function readLocalBuffer(relativePath: string): Promise<Buffer> {
  const { fullPath } = resolveSafeStoragePath(relativePath);
  const info = await stat(fullPath);
  if (!info.isFile()) {
    throw new Error('File not found');
  }
  return readFile(fullPath);
}

export async function deleteLocalBuffer(relativePath: string): Promise<void> {
  const { fullPath } = resolveSafeStoragePath(relativePath);
  try {
    await unlink(fullPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err;
    }
  }
}
