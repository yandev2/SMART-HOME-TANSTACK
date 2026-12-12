import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { serverEnv } from '@repo/env/server';

export async function saveLocalBuffer(relativePath: string, data: Uint8Array): Promise<string> {
  const safeRel = relativePath.replace(/^\/+/, '').replace(/\.\./g, '');
  const fullPath = resolve(serverEnv.STORAGE_LOCAL_ROOT, safeRel);
  await mkdir(dirname(fullPath), { recursive: true });
  await writeFile(fullPath, data);
  return safeRel;
}

export async function readLocalBuffer(relativePath: string): Promise<Buffer> {
  const safeRel = relativePath.replace(/^\/+/, '').replace(/\.\./g, '');
  const fullPath = resolve(serverEnv.STORAGE_LOCAL_ROOT, safeRel);
  const info = await stat(fullPath);
  if (!info.isFile()) {
    throw new Error('File not found');
  }
  return readFile(fullPath);
}
