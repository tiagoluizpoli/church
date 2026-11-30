import type { SharedServices } from '../../../packages/db/src/machine-scope';

/**
 * A machine's shared-mode values (ADR-0018) as `church-shared.env` names
 * them: a non-superuser role on a non-default port, storage on its own
 * endpoint and key, SMTP on its own host. Placeholders on `.invalid` hosts,
 * so no test reaches a real server.
 */

export const SHARED_DATABASE_HOST = 'db.shared.invalid';
export const SHARED_DATABASE_PASSWORD = 'db-placeholder';
export const SHARED_DATABASE_SERVER = `postgresql://church_worktrees:${SHARED_DATABASE_PASSWORD}@${SHARED_DATABASE_HOST}:6543`;
export const SHARED_STORAGE_ENDPOINT = 'https://storage.shared.invalid';
export const SHARED_STORAGE_SECRET = 'storage-placeholder';
export const SHARED_SMTP_HOST = 'mail.shared.invalid';

export const SHARED_VALUES: Record<string, string> = {
  CHURCH_MACHINE: 'laptop',
  CHURCH_SHARED_DATABASE_URL: SHARED_DATABASE_SERVER,
  CHURCH_SHARED_S3_ENDPOINT: SHARED_STORAGE_ENDPOINT,
  CHURCH_SHARED_S3_ACCESS_KEY_ID: 'church-worktrees',
  CHURCH_SHARED_S3_SECRET_ACCESS_KEY: SHARED_STORAGE_SECRET,
  CHURCH_SHARED_SMTP_HOST: SHARED_SMTP_HOST,
  CHURCH_SHARED_SMTP_PORT: '2525',
};

/** What `sharedServicesFrom` parses `SHARED_VALUES` into. */
export const SHARED_SERVICES: SharedServices = {
  machine: 'laptop',
  databaseServerUrl: SHARED_DATABASE_SERVER,
  storage: {
    endpoint: SHARED_STORAGE_ENDPOINT,
    accessKeyId: 'church-worktrees',
    secretAccessKey: SHARED_STORAGE_SECRET,
  },
  smtp: { host: SHARED_SMTP_HOST, port: 2525 },
};

export interface SharedValuesContentInput {
  /** Values written instead (an empty string writes `KEY=`). */
  overrides?: Record<string, string>;
  /** Values left out of the file. */
  omit?: string[];
}

/** `church-shared.env` content for shared mode. */
export function sharedValuesContent(
  input: SharedValuesContentInput = {},
): string {
  const values = { ...SHARED_VALUES, ...input.overrides };
  return Object.entries(values)
    .filter(([key]) => !input.omit?.includes(key))
    .map(([key, value]) => `${key}=${value}\n`)
    .join('');
}
