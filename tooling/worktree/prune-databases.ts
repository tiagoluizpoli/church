import {
  dropDatabases,
  isWorktreeDatabaseName,
  listMachineMarks,
  listWorktreeDatabases,
} from '../../packages/db/src/drop-databases';
import {
  assertMachineSlug,
  type MachineScope,
  machineIdentityPrefix,
  machineScopedWorktree,
  SHARED_DATABASE_URL_VARIABLE,
  type SharedServices,
} from '../../packages/db/src/machine-scope';
import { databaseServerUrl } from './database-targets';
import { activeWorktreeIdentities } from './local-env';
import { checkoutSharedServices, SHARED_VALUES_FILE } from './shared-values';
import { deleteBucket, listBuckets, storageClient } from './storage-buckets';
import {
  BUCKET_PREFIX,
  storageTarget,
  worktreeBucketName,
} from './storage-targets';

/**
 * `bun run db:prune [-- [--machine <slug>] [--apply]]`: recovers databases
 * and `church-<worktree>` storage buckets a worktree removal left behind
 * (PostgreSQL or storage was down, or hooks were skipped) (ADR-0005).
 * Compares the worktree database namespace with this repository's active worktrees
 * and reports the stale ones; only `--apply` drops them. `church` and every
 * database outside `church_<worktree>_<dev|int|e2e>` are never selected.
 *
 * An active worktree owns every `church_<identity>_…` database, including the
 * scratch databases its integration tests create, so nothing a still-present
 * worktree may be using is touched. A stale worktree whose identity extends
 * an active one (`feature_x` beside `feature`) is therefore kept until that
 * active worktree is gone too.
 *
 * Shared mode (ADR-0018) limits selection to this machine's prefix first;
 * `--machine <slug>` targets another machine's leftovers instead. Both also
 * require the machine mark shared-mode bootstrap writes; local mode never
 * selects a marked database (local mode's PostgreSQL may be the shared server,
 * holding every machine's), and a marked database keeps its bucket.
 */

const APPLY_FLAG = '--apply';
const MACHINE_FLAG = '--machine';

interface ServicesInput {
  /** Shared mode: the machine whose prefixed names are in scope; the active
   * identities are scoped with it. Local mode when undefined. */
  services?: MachineScope;
}

interface ScopedIdentitiesInput extends ServicesInput {
  activeIdentities: Set<string>;
}

function scopedIdentities(input: ScopedIdentitiesInput): string[] {
  const { services } = input;
  return [...input.activeIdentities].map((worktree) =>
    machineScopedWorktree({ worktree, services }),
  );
}

interface MachineMarksInput extends ServicesInput {
  /** The machine each marked database's comment names (shared-mode
   * bootstrap marks every database it creates). */
  machineMarks?: ReadonlyMap<string, string>;
}

interface MarkedInput extends MachineMarksInput {
  database: string;
}

/** Whether a database's machine mark puts it in this mode's scope: local
 * mode only unmarked databases, shared mode only its own machine's. Local
 * mode's PostgreSQL may be the shared server, holding every machine's. */
function isMarkInScope(input: MarkedInput): boolean {
  const { machineMarks, database, services } = input;
  return machineMarks?.get(database) === services?.machine;
}

export interface MarkedOutDatabasesInput extends MachineMarksInput {
  databases: string[];
}

/** The databases a machine mark keeps out of this mode's scope; their
 * buckets are kept too. */
export function markedOutDatabases(input: MarkedOutDatabasesInput): string[] {
  return input.databases.filter(
    (database) => !isMarkInScope({ ...input, database }),
  );
}

export interface SelectStaleDatabasesInput extends MachineMarksInput {
  databases: string[];
  activeIdentities: Set<string>;
}

export function selectStaleDatabases(
  input: SelectStaleDatabasesInput,
): string[] {
  const { services } = input;
  const ownedPrefixes = scopedIdentities(input).map(
    (worktree) => `church_${worktree}_`,
  );
  // Shared mode never reaches outside this machine's prefix: no other
  // machine's names, and no unprefixed ones.
  const machinePrefix = services ? machineIdentityPrefix(services) : '';
  const scopePrefix = `church_${machinePrefix}`;

  return input.databases.filter(
    (database) =>
      isWorktreeDatabaseName({ database }) &&
      database.startsWith(scopePrefix) &&
      isMarkInScope({ ...input, database }) &&
      !ownedPrefixes.some((prefix) => database.startsWith(prefix)),
  );
}

export interface SelectStaleBucketsInput extends ServicesInput {
  buckets: string[];
  activeIdentities: Set<string>;
  /** The stale worktree databases: evidence a readable-name bucket was a worktree's. */
  staleDatabases: string[];
  /** Databases a machine mark keeps out of scope (`markedOutDatabases`):
   * their buckets are never selected, hashed or not. */
  markedOutDatabases?: string[];
}

interface DatabasesInput {
  databases: string[];
}

/** The bucket names of these databases' worktrees. */
function worktreeBuckets(input: DatabasesInput): Set<string> {
  return new Set(
    input.databases.map((database) =>
      worktreeBucketName({
        worktree: database
          .replace(/^church_/, '')
          .replace(/_(dev|int|e2e)$/, ''),
      }),
    ),
  );
}

// `church-<words>` or `church-<words>--<8 hex>`: the only shapes
// worktreeBucketName produces (identities are `[a-z0-9_]`, `__<hash>` when hashed).
const WORKTREE_BUCKET_NAME =
  /^church-([a-z0-9]+(?:-[a-z0-9]+)*?)(--[0-9a-f]{8})?$/;
const HASHED_BUCKET_NAME = /--[0-9a-f]{8}$/;
// Never a feature worktree's (worktree-identity.ts reserves them).
const RESERVED_BUCKETS = new Set(['church-develop', 'church-unspecified']);

/**
 * Stale buckets of removed worktrees. A `church-` bucket is selected only in
 * a worktree bucket's exact shape, never reserved, and, unless its name
 * carries the identity hash only tooling writes, only beside a stale
 * database of the same worktree: a hand-made `church-uploads` stays.
 */
export function selectStaleBuckets(input: SelectStaleBucketsInput): string[] {
  const { services } = input;
  const owned = new Set(
    scopedIdentities(input).map((worktree) => worktreeBucketName({ worktree })),
  );
  const machinePrefix = services && machineIdentityPrefix(services);
  const scopePrefix = machinePrefix
    ? worktreeBucketName({ worktree: machinePrefix })
    : BUCKET_PREFIX;
  const staleWorktreeBuckets = worktreeBuckets({
    databases: input.staleDatabases,
  });
  const markedOutBuckets = worktreeBuckets({
    databases: input.markedOutDatabases ?? [],
  });

  return input.buckets.filter(
    (bucket) =>
      WORKTREE_BUCKET_NAME.test(bucket) &&
      bucket.startsWith(scopePrefix) &&
      !RESERVED_BUCKETS.has(bucket) &&
      !owned.has(bucket) &&
      !markedOutBuckets.has(bucket) &&
      (HASHED_BUCKET_NAME.test(bucket) || staleWorktreeBuckets.has(bucket)),
  );
}

interface ArgvInput {
  argv: string[];
}

interface PruneArguments {
  apply: boolean;
  /** The `--machine` slug, unvalidated. */
  machine: string | undefined;
}

function parseArguments(input: ArgvInput): PruneArguments {
  const { argv } = input;
  const machineAt = argv.indexOf(MACHINE_FLAG);
  const machine = machineAt === -1 ? undefined : argv[machineAt + 1];
  const unknown = argv.filter(
    (arg, index) =>
      arg !== APPLY_FLAG &&
      index !== machineAt &&
      (machineAt === -1 || index !== machineAt + 1),
  );

  if (unknown.length > 0) {
    throw new Error(
      `Unknown argument ${unknown.join(' ')}; the only options are ${APPLY_FLAG} and ${MACHINE_FLAG} <slug>.`,
    );
  }
  if (machineAt !== -1 && (machine === undefined || machine === APPLY_FLAG)) {
    throw new Error(`${MACHINE_FLAG} needs a machine slug.`);
  }

  return { apply: argv.includes(APPLY_FLAG), machine };
}

export interface PruneScopeInput extends ArgvInput {
  cwd: string;
}

export interface PruneScope {
  apply: boolean;
  /** Shared mode: the machine whose prefixed names are in scope. */
  services: SharedServices | undefined;
  /** The identities whose names are kept. */
  activeIdentities: Set<string>;
}

/**
 * What `db:prune` may select, without touching PostgreSQL: local mode every
 * unprefixed worktree name, shared mode only this machine's prefix, and
 * `--machine <slug>` only that machine's. Local worktrees are active for
 * this machine's prefix; another machine's worktrees are invisible here, so
 * none of its names is kept.
 */
export function pruneScope(input: PruneScopeInput): PruneScope {
  const { apply, machine } = parseArguments(input);
  const own = checkoutSharedServices(input);

  if (machine !== undefined && !own) {
    throw new Error(
      `${MACHINE_FLAG} needs shared mode; set ${SHARED_DATABASE_URL_VARIABLE} in ${SHARED_VALUES_FILE}.`,
    );
  }
  if (machine !== undefined) {
    assertMachineSlug({ machine, source: MACHINE_FLAG });
  }

  // The same services and key; only the machine whose names are in scope
  // changes.
  const services = own && machine !== undefined ? { ...own, machine } : own;
  const isOtherMachine = services?.machine !== own?.machine;

  return {
    apply,
    services,
    activeIdentities: isOtherMachine
      ? new Set()
      : activeWorktreeIdentities(input),
  };
}

async function prune(input: PruneScopeInput): Promise<void> {
  const { apply, services, activeIdentities } = pruneScope(input);
  const serverUrl = databaseServerUrl({ services }).toString();
  const databases = await listWorktreeDatabases({ serverUrl });
  const machineMarks = await listMachineMarks({ serverUrl });
  const stale = selectStaleDatabases({
    databases,
    machineMarks,
    activeIdentities,
    services,
  });
  // Listing needs only ListAllMyBuckets; selection keeps to `church-*`.
  const client = storageClient({ target: storageTarget({ services }) });
  const staleBuckets = selectStaleBuckets({
    buckets: await listBuckets({ client }),
    activeIdentities,
    staleDatabases: stale,
    markedOutDatabases: markedOutDatabases({
      databases,
      machineMarks,
      services,
    }),
    services,
  });

  if (stale.length + staleBuckets.length === 0) {
    console.log('db:prune: no stale worktree databases or buckets.');
    return;
  }

  if (!apply) {
    for (const name of [...stale, ...staleBuckets]) {
      console.log(`db:prune stale: ${name}`);
    }
    const machineArgument = input.argv.includes(MACHINE_FLAG)
      ? ` ${MACHINE_FLAG} ${services?.machine}`
      : '';
    console.log(
      `db:prune: ${stale.length + staleBuckets.length} stale; rerun with \`bun run db:prune --${machineArgument} ${APPLY_FLAG}\` to drop them.`,
    );
    return;
  }

  const dropped = await dropDatabases({ serverUrl, databases: stale });

  for (const { database, existed } of dropped) {
    console.log(
      `db:prune ${database}: ${existed ? 'dropped' : 'already absent'}`,
    );
  }

  for (const bucket of staleBuckets) {
    const existed = await deleteBucket({ client, bucket });
    console.log(
      `db:prune ${bucket}: ${existed ? 'deleted' : 'already absent'}`,
    );
  }
}

async function main(): Promise<void> {
  try {
    await prune({ argv: process.argv.slice(2), cwd: process.cwd() });
  } catch (error) {
    console.error(
      `✖ db:prune failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    console.error(
      'Nothing past the failure was dropped; fix the cause (`bun run db:start` if PostgreSQL or the storage service is down, or in shared mode check that the shared database server and storage are reachable), then rerun.',
    );
    process.exit(1);
  }
}

if (import.meta.main) {
  await main();
}
