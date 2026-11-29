/**
 * The worktree's storage target on the root Compose RustFS (docker-compose.yml
 * `storage`, ADR-0005): fixed published port and local-only root credentials.
 * Shared mode uses the same on the services host.
 * Dependency-free, so env:local loads before dependencies are installed.
 */
export const LOCAL_STORAGE_PORT = 9000;
export const LOCAL_STORAGE_ENDPOINT = `http://127.0.0.1:${LOCAL_STORAGE_PORT}`;
export const LOCAL_STORAGE_CREDENTIAL = 'rustfsadmin';
export const BUCKET_PREFIX = 'church-';
// Shared mode (ADR-0018): the services host's RustFS and Mailpit, on the
// local stack's ports and credentials.
export const SHARED_SMTP_PORT = 1025;

export interface StorageEndpointInput {
  /** The shared-mode services host; loopback when undefined. */
  host?: string;
}

export function storageEndpoint(input: StorageEndpointInput): string {
  return input.host
    ? `http://${input.host}:${LOCAL_STORAGE_PORT}`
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
