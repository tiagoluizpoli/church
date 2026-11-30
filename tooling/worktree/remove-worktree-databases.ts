import {
  DATABASE_PURPOSES,
  expectedDatabaseName,
} from '../../packages/db/src/database-target-resolver';
import {
  DatabaseDropError,
  type DroppedDatabase,
  dropDatabases,
  listWorktreeDatabases,
} from '../../packages/db/src/drop-databases';
import { isIntegrationWorkerDatabaseName } from '../../packages/db/src/integration-worker-database-name';
import {
  machineScopedWorktree,
  type SharedServices,
} from '../../packages/db/src/machine-scope';
import type { Instant } from '../../packages/time/src/brands';
import { now } from '../../packages/time/src/now';
import {
  errorMessage,
  tryRecordFailureBundle,
} from '../diagnostics/failure-bundle';
import { databaseServerUrl } from './database-targets';
import {
  activeWorktreeIdentities,
  readGeneratedWorktreeIdentity,
} from './local-env';
import { checkoutSharedServices } from './shared-values';
import { deleteBucket, storageClient } from './storage-buckets';
import {
  type StorageTarget,
  storageTarget,
  worktreeBucketName,
} from './storage-targets';
import { PRIMARY_WORKTREE_IDENTITY } from './worktree-identity';

/**
 * The Worktrunk `pre-remove` hook (ADR-0005), run in the worktree being
 * removed. Drops exactly its three databases, named by the identity in its
 * generated `.env.local`, after terminating their active connections, and
 * then deletes its `church-<worktree>` storage bucket. It
 * never blocks the removal: when PostgreSQL is unavailable, another active
 * worktree holds the same identity, or the drop fails, it warns, keeps the
 * databases, points to `db:prune`, and leaves a diagnostic bundle in the
 * shared Git directory, which outlives the removed worktree. In shared mode
 * (ADR-0018) it drops only this machine's prefixed names on the configured
 * database server and storage, as their non-superuser role and key: the
 * forced drop ends only that role's own sessions.
 */

const PRUNE_HINT =
  'Once the cause is fixed, `bun run db:prune -- --apply` from any worktree removes them.';

export type RemovalOutcome =
  | { kind: 'dropped'; databases: DroppedDatabase[] }
  | { kind: 'no-identity' }
  | { kind: 'primary' }
  | { kind: 'shared-identity'; worktree: string }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'failed'; reason: string };

export interface RemoveWorktreeDatabasesInput {
  cwd: string;
  /** Defaults to this mode's server (`removalTargets`). */
  serverUrl?: string;
}

export interface RemovalTargetsInput {
  cwd: string;
  /** The identity in the worktree's generated `.env.local`. */
  worktree: string;
}

export interface RemovalTargets {
  /** Shared mode (ADR-0018); undefined in local mode. */
  services: SharedServices | undefined;
  serverUrl: string;
  storage: StorageTarget;
  bucket: string;
}

/** Where this worktree's databases and bucket live, and the bucket's name:
 * machine-prefixed on the configured services in shared mode. */
export function removalTargets(input: RemovalTargetsInput): RemovalTargets {
  const services = checkoutSharedServices(input);
  const scoped = machineScopedWorktree({ worktree: input.worktree, services });

  return {
    services,
    serverUrl: databaseServerUrl({ services }).toString(),
    storage: storageTarget({ services }),
    bucket: worktreeBucketName({ worktree: scoped }),
  };
}

export interface SelectWorktreeDatabasesInput {
  databases: string[];
  worktree: string;
  /** Shared mode: only this machine's prefixed names. */
  services?: SharedServices;
}

/** The worktree's own standard and per-worker databases among `databases`. */
export function selectWorktreeDatabases(
  input: SelectWorktreeDatabasesInput,
): string[] {
  const { databases, services } = input;
  const worktree = machineScopedWorktree({
    worktree: input.worktree,
    services,
  });
  const standardDatabases = DATABASE_PURPOSES.map((purpose) =>
    expectedDatabaseName({ purpose, worktree }),
  );
  return databases.filter(
    (database) =>
      standardDatabases.includes(database) ||
      isIntegrationWorkerDatabaseName({ database, worktree }),
  );
}

export async function removeWorktreeDatabases(
  input: RemoveWorktreeDatabasesInput,
): Promise<RemovalOutcome> {
  try {
    const worktree = readGeneratedWorktreeIdentity({ cwd: input.cwd });

    if (worktree === undefined) return { kind: 'no-identity' };
    if (worktree === PRIMARY_WORKTREE_IDENTITY) return { kind: 'primary' };

    const others = activeWorktreeIdentities({
      cwd: input.cwd,
      excludeCurrent: true,
    });
    if (others.has(worktree)) return { kind: 'shared-identity', worktree };

    const targets = removalTargets({ cwd: input.cwd, worktree });
    const { services } = targets;
    const serverUrl = input.serverUrl ?? targets.serverUrl;
    const databases = await listWorktreeDatabases({ serverUrl });
    const databasesToDrop = selectWorktreeDatabases({
      databases,
      worktree,
      services,
    });

    return {
      kind: 'dropped',
      databases: await dropDatabases({
        serverUrl,
        databases: databasesToDrop,
      }),
    };
  } catch (error) {
    if (error instanceof DatabaseDropError && error.step === 'connect') {
      return { kind: 'unavailable', reason: errorMessage({ error }) };
    }
    return { kind: 'failed', reason: errorMessage({ error }) };
  }
}

interface OutcomeInput {
  outcome: RemovalOutcome;
}

interface RemovalReport {
  /** The databases were kept although the worktree is going away. */
  kept: boolean;
  lines: string[];
}

function describeRemoval(input: OutcomeInput): RemovalReport {
  const { outcome } = input;

  switch (outcome.kind) {
    case 'dropped':
      return {
        kept: false,
        lines: outcome.databases.map(
          ({ database, existed }) =>
            `worktree removal ${database}: ${existed ? 'dropped' : 'already absent'}`,
        ),
      };
    case 'no-identity':
      return {
        kept: false,
        lines: [
          'worktree removal: no generated .env.local identity, so no databases to drop.',
        ],
      };
    case 'primary':
      return {
        kept: false,
        lines: ['worktree removal: the primary checkout keeps its databases.'],
      };
    case 'shared-identity':
      return {
        kept: true,
        lines: [
          `⚠ worktree removal: another active worktree also holds identity "${outcome.worktree}", so its databases were kept.`,
        ],
      };
    case 'unavailable':
      return {
        kept: true,
        lines: [
          `⚠ worktree removal: PostgreSQL is unavailable (${outcome.reason}); this worktree's databases were kept. ${PRUNE_HINT}`,
        ],
      };
    case 'failed':
      return {
        kept: true,
        lines: [
          `⚠ worktree removal: ${outcome.reason}; this worktree's databases were kept. ${PRUNE_HINT}`,
        ],
      };
  }
}

export interface ReportRemovalInput {
  cwd: string;
  outcome: RemovalOutcome;
  startedAt: Instant;
}

/** Prints the outcome; kept databases also leave a failure bundle. The
 * hook still exits 0, so the bundle records that status. */
export function reportRemoval(input: ReportRemovalInput): void {
  const { kept, lines } = describeRemoval({ outcome: input.outcome });
  const print = kept ? console.warn : console.log;
  for (const line of lines) print(line);
  if (!kept) return;

  tryRecordFailureBundle({
    cwd: input.cwd,
    record: {
      command: 'worktree:remove',
      step: 'databases',
      commandLine: ['bun', 'tooling/worktree/remove-worktree-databases.ts'],
      purpose: null,
      startedAt: input.startedAt,
      finishedAt: now(),
      exitStatus: 0,
      signal: null,
      output: `${lines.join('\n')}\n`,
    },
    artifacts: null,
  });
}

/** Deletes the worktree's bucket once its databases were dropped (the same
 * identity checks apply); warns, never throws, so removal proceeds. */
interface RemoveWorktreeBucketInput {
  cwd: string;
}

async function removeWorktreeBucket(
  input: RemoveWorktreeBucketInput,
): Promise<void> {
  const worktree = readGeneratedWorktreeIdentity({ cwd: input.cwd });
  if (worktree === undefined) return;
  const { bucket, storage } = removalTargets({
    cwd: input.cwd,
    worktree,
  });
  try {
    const existed = await deleteBucket({
      client: storageClient({ target: storage }),
      bucket,
    });
    console.log(
      `worktree removal ${bucket}: ${existed ? 'deleted' : 'already absent'}`,
    );
  } catch (error) {
    console.warn(
      `⚠ worktree removal: bucket ${bucket} was kept (${errorMessage({ error })}). ${PRUNE_HINT}`,
    );
  }
}

async function main(): Promise<void> {
  const startedAt = now();
  const outcome = await removeWorktreeDatabases({ cwd: process.cwd() });
  reportRemoval({ cwd: process.cwd(), outcome, startedAt });
  if (outcome.kind === 'dropped') {
    await removeWorktreeBucket({ cwd: process.cwd() });
  }
}

if (import.meta.main) {
  await main();
}
