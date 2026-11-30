import {
  type DatabasePurpose,
  expectedDatabaseName,
} from '../../packages/db/src/database-target-resolver';
import {
  machineScopedWorktree,
  type SharedServices,
} from '../../packages/db/src/machine-scope';

/**
 * The worktree's three database targets (ADR-0005), all on the one root
 * Compose PostgreSQL (docker-compose.yml: fixed published port, default local
 * credentials), or in shared mode on the configured database server
 * (ADR-0018: its own user, password, host and port, machine-prefixed
 * names). Names come from
 * `expectedDatabaseName`, so every target is exactly what the purpose
 * resolver accepts for this worktree.
 */

export const DATABASE_PORT = 5444;
const DEFAULT_POSTGRES_PORT = 5432;

// Loopback IPv4: Compose may publish only on 127.0.0.1, which `localhost`
// can miss when it resolves to ::1 first.
export const LOCAL_DATABASE_SERVER_URL = `postgresql://postgres:postgres@127.0.0.1:${DATABASE_PORT}`;

export const WORKTREE_DATABASE_PURPOSES: DatabasePurpose[] = [
  'development',
  'integration',
  'e2e',
];

export interface DatabaseServerUrlInput {
  /** Shared mode; loopback when undefined. */
  services?: SharedServices;
}

/** The PostgreSQL server every worktree database of this mode lives on. */
export function databaseServerUrl(input: DatabaseServerUrlInput): URL {
  const { services } = input;
  return new URL(services?.databaseServerUrl ?? LOCAL_DATABASE_SERVER_URL);
}

export interface SharedDatabaseAddressInput {
  services: SharedServices;
}

export interface ServerAddress {
  host: string;
  port: number;
}

/** The shared database server's host and port (5432 unless given): what
 * probes and messages name, never its credentials. */
export function sharedDatabaseAddress(
  input: SharedDatabaseAddressInput,
): ServerAddress {
  const { hostname, port } = new URL(input.services.databaseServerUrl);
  return { host: hostname, port: Number(port) || DEFAULT_POSTGRES_PORT };
}

export type WorktreeDatabaseUrls = Record<DatabasePurpose, string>;

export interface WorktreeDatabaseUrlsInput {
  worktree: string;
  /** Shared mode; loopback when undefined. */
  services?: SharedServices;
}

export function worktreeDatabaseUrls(
  input: WorktreeDatabaseUrlsInput,
): WorktreeDatabaseUrls {
  const urls = {} as WorktreeDatabaseUrls;
  const worktree = machineScopedWorktree({
    worktree: input.worktree,
    services: input.services,
  });

  for (const purpose of WORKTREE_DATABASE_PURPOSES) {
    const url = databaseServerUrl(input);
    url.pathname = `/${expectedDatabaseName({ purpose, worktree })}`;
    urls[purpose] = url.toString();
  }

  return urls;
}
