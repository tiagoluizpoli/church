import { join } from 'node:path';
import {
  DeploymentMigrationFailure,
  failureReason,
  runDeploymentMigrations,
} from '../deployment-migration';
import {
  DeploymentPreflightFailure,
  runDeploymentPreflights,
} from '../deployment-preflight';

/**
 * The deployed `migrate` service: the preflights, then the pending migrations.
 *
 * Exits NOTHING_APPLIED only when that is certain; the rollout
 * (tooling/deployment/deploy.ts) puts the previous version back on that code
 * alone. Every other failure exits 1, which Varlock and Bun also use on their
 * own, for example for a killed process, so 1 proves nothing.
 */
const NOTHING_APPLIED = 3;
const UNKNOWN = 1;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('✖ Missing prerequisite: DATABASE_URL is not set.');
  process.exit(NOTHING_APPLIED);
}
const input = {
  databaseUrl,
  migrationsFolder: join(import.meta.dirname, '../migrations'),
};

try {
  const results = await runDeploymentPreflights(input);
  for (const result of results) console.log(`✔ ${result}`);
} catch (error) {
  const reason =
    error instanceof DeploymentPreflightFailure
      ? error.message
      : `The migration preflight failed: ${failureReason(error)}`;
  console.error(`✖ ${reason}\n✖ Nothing was applied.`);
  process.exit(NOTHING_APPLIED);
}

try {
  const applied = await runDeploymentMigrations(input);
  console.log(
    applied.length > 0
      ? `✔ Applied ${applied.join(', ')}.`
      : '✔ No migration is pending.',
  );
} catch (error) {
  if (error instanceof DeploymentMigrationFailure && error.nothingApplied) {
    console.error(
      `✖ ${error.message}\n✖ Every migration of this deployment was rolled back; nothing was applied.`,
    );
    process.exit(NOTHING_APPLIED);
  }
  const reason =
    error instanceof DeploymentMigrationFailure
      ? error.message
      : `The migrations failed: ${failureReason(error)}`;
  console.error(
    `✖ ${reason}\n✖ It is not certain whether the migrations were applied; compare drizzle.__drizzle_migrations with the journal.`,
  );
  process.exit(UNKNOWN);
}
