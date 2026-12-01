import type { SharedServices } from '../../packages/db/src/machine-scope';

/**
 * The worktree's storage target on the root Compose RustFS (docker-compose.yml
 * `storage`, ADR-0005): fixed published port and local-only root credentials.
 * Shared mode (ADR-0018) uses the configured endpoint and key instead.
 * Dependency-free, so env:local loads before dependencies are installed.
 */
export const STORAGE_PORT = 9000;
export const LOCAL_STORAGE_ENDPOINT = `http://127.0.0.1:${STORAGE_PORT}`;
const LOCAL_STORAGE_CREDENTIAL = 'rustfsadmin';
export const BUCKET_PREFIX = 'church-';

export interface StorageTarget {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export const LOCAL_STORAGE_TARGET: StorageTarget = {
  endpoint: LOCAL_STORAGE_ENDPOINT,
  accessKeyId: LOCAL_STORAGE_CREDENTIAL,
  secretAccessKey: LOCAL_STORAGE_CREDENTIAL,
};

export interface StorageTargetInput {
  /** Shared mode; loopback when undefined. */
  services?: SharedServices;
}

/** The storage service and key every worktree bucket of this mode uses. */
export function storageTarget(input: StorageTargetInput): StorageTarget {
  return input.services?.storage ?? LOCAL_STORAGE_TARGET;
}

export interface WorktreeBucketNameInput {
  worktree: string;
}

/** `church-<identity>` (pass the machine-scoped identity), underscores as hyphens (bucket names allow neither
 * underscores nor uppercase). */
export function worktreeBucketName(input: WorktreeBucketNameInput): string {
  return `${BUCKET_PREFIX}${input.worktree.replaceAll('_', '-')}`;
}
