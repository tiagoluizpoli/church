import {
  type DatabasePurpose,
  resolveDatabaseTarget,
} from '../../packages/db/src/database-target-resolver';
import {
  machineScopedWorktree,
  type SharedServices,
} from '../../packages/db/src/machine-scope';
import { provisionDatabases } from '../../packages/db/src/provision-databases';
import {
  WORKTREE_DATABASE_PURPOSES,
  worktreeDatabaseUrls,
} from './database-targets';
import { readGeneratedWorktreeIdentity, worktreeContext } from './local-env';
import { readSharedValues, sharedServices } from './shared-values';
import { ensurePublicReadBucket, localStorageClient } from './storage-buckets';
import { storageEndpoint, worktreeBucketName } from './storage-targets';

/**
 * `bun run db:bootstrap`: creates and migrates the current worktree's
 * development, integration, and E2E databases (ADR-0005) from the identity
 * in its generated `.env.local`, then its `church-<worktree>` storage bucket
 * with anonymous read on `public/*`. Rerunnable: existing databases and the
 * bucket are reused, pending migrations applied, nothing is seeded or dropped. A failure names
 * its step and keeps whatever already succeeded for diagnosis. In shared mode
 * (ADR-0018) all of them live on the services host, machine-prefixed.
 */

// The dedicated test databases first: a development database that fails to
// migrate (the primary's long-lived `church`) must not block them.
const PROVISIONING_ORDER: DatabasePurpose[] = [
  'integration',
  'e2e',
  'development',
];

interface BootstrapInput {
  worktree: string;
  services: SharedServices | undefined;
}

async function bootstrapDatabases(input: BootstrapInput): Promise<void> {
  const { services } = input;
  const urls = worktreeDatabaseUrls(input);
  const worktree = machineScopedWorktree(input);

  // Every target must be exactly what its purpose resolver will accept.
  for (const purpose of WORKTREE_DATABASE_PURPOSES) {
    resolveDatabaseTarget({ purpose, worktree, candidates: urls });
  }

  const provisioned = await provisionDatabases({
    databaseUrls: PROVISIONING_ORDER.map((purpose) => urls[purpose]),
    machine: services?.machine,
  });

  for (const { database, created } of provisioned) {
    console.log(
      `db:bootstrap ${database}: ${created ? 'created' : 'exists'}, migrated`,
    );
  }

  const bucket = worktreeBucketName({ worktree });
  const created = await ensurePublicReadBucket({
    client: localStorageClient({
      endpoint: storageEndpoint({ host: services?.host }),
    }),
    bucket,
  });
  console.log(
    `db:bootstrap bucket ${bucket}: ${created ? 'created' : 'exists'}, public/* readable`,
  );
}

interface ReportFailureInput {
  error: unknown;
  services: SharedServices | undefined;
}

function reportFailure({ error, services }: ReportFailureInput): never {
  console.error(
    `✖ db:bootstrap failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  console.error(
    services
      ? `Completed databases are kept; check that the shared services host ${services.host} is reachable (or remove CHURCH_SERVICES_HOST from church-shared.env to switch to local), then rerun \`bun run db:bootstrap\`.`
      : 'Completed databases are kept; fix the cause (`bun run db:start` if PostgreSQL or the storage service is down), then rerun `bun run db:bootstrap`.',
  );
  process.exit(1);
}

async function main(): Promise<void> {
  let services: SharedServices | undefined;

  try {
    const cwd = process.cwd();
    const worktree = readGeneratedWorktreeIdentity({ cwd });

    if (!worktree) {
      throw new Error(
        'This worktree has no generated .env.local identity. Run `bun run env:local` first, then rerun.',
      );
    }

    const { commonDir } = worktreeContext({ cwd });
    services = sharedServices({ shared: readSharedValues({ commonDir }) });
    await bootstrapDatabases({ worktree, services });
  } catch (error) {
    reportFailure({ error, services });
  }
}

if (import.meta.main) {
  await main();
}
