import type { SharedServices } from '../../packages/db/src/machine-scope';

/**
 * The worktree's storage target on the root Compose RustFS (docker-compose.yml
 * `storage`, ADR-0005): fixed published port and local-only root credentials.
 * Shared mode (ADR-0018) uses the same on the services host.
 * Dependency-free, so env:local loads before dependencies are installed.
 */
export const STORAGE_PORT = 9000;
export const LOCAL_STORAGE_ENDPOINT = `http://127.0.0.1:${STORAGE_PORT}`;
export const LOCAL_STORAGE_CREDENTIAL = 'rustfsadmin';
export const BUCKET_PREFIX = 'church-';

export interface StorageEndpointInput {
  /** Shared mode; loopback when undefined. */
  services?: SharedServices;
}

export function storageEndpoint(input: StorageEndpointInput): string {
  const { services } = input;
  return services
    ? `http://${services.host}:${STORAGE_PORT}`
    : LOCAL_STORAGE_ENDPOINT;
}

export interface WorktreeBucketNameInput {
  worktree: string;
}

/** `church-<identity>` (pass the machine-scoped identity), underscores as hyphens (bucket names allow neither
 * underscores nor uppercase). */
export function worktreeBucketName(input: WorktreeBucketNameInput): string {
  return `${BUCKET_PREFIX}${input.worktree.replaceAll('_', '-')}`;
}
