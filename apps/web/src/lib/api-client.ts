import { clientEnv } from '@repo/env/client';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function resolveApiUrl(path: string): string {
  const base = clientEnv.VITE_API_BASE_URL.replace(/\/+$/, '');
  return `${base}${path}`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(resolveApiUrl(path), {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
    } | null;
    throw new ApiClientError(
      res.status,
      body?.error || `Permintaan gagal (${String(res.status)})`,
      body?.code,
    );
  }

  return (await res.json()) as T;
}
