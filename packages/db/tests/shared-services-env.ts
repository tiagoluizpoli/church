import { vi } from 'vitest';
import { SHARED_DATABASE_URL_VARIABLE } from '@/machine-scope';

/**
 * Shared mode as Varlock declares it to a process (ADR-0018): the
 * machine-shared values `env:local` copies into `.env.local`. A
 * non-superuser role on a non-default port, never a reachable server.
 */

export const SHARED_DATABASE_HOST = 'db.shared.invalid';
export const SHARED_DATABASE_SERVER = `postgresql://church_worktrees:placeholder@${SHARED_DATABASE_HOST}:6543`;

export const SHARED_SERVICE_VALUES: Record<string, string> = {
  CHURCH_MACHINE: 'laptop',
  CHURCH_SHARED_DATABASE_URL: SHARED_DATABASE_SERVER,
  CHURCH_SHARED_S3_ENDPOINT: 'https://storage.shared.invalid',
  CHURCH_SHARED_S3_ACCESS_KEY_ID: 'church-worktrees',
  CHURCH_SHARED_S3_SECRET_ACCESS_KEY: 'placeholder',
  CHURCH_SHARED_SMTP_HOST: 'mail.shared.invalid',
  CHURCH_SHARED_SMTP_PORT: '1025',
};

export interface StubSharedServicesInput {
  /** Values stubbed instead (an empty string unsets one). */
  overrides?: Record<string, string>;
}

export function stubSharedServices(input: StubSharedServicesInput = {}): void {
  const values = { ...SHARED_SERVICE_VALUES, ...input.overrides };
  for (const [key, value] of Object.entries(values)) {
    vi.stubEnv(key, value);
  }
}

/** Local mode (ADR-0005 names), whatever mode this machine runs in: shared
 * mode is on only while its switch is set. */
export function stubLocalMode(): void {
  vi.stubEnv(SHARED_DATABASE_URL_VARIABLE, undefined);
}
