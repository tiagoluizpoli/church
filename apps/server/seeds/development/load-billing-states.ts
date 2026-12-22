import { getDevelopmentDatabaseUrl } from '@church/db/development-database-url';
import pg from 'pg';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';

const COMMAND = 'db:seed:billing-states';

/**
 * `bun run db:seed:billing-states`: adds the four billing-states Churches to
 * this worktree's development database beside the development graph, or
 * replaces them; nothing else is touched.
 */
async function loadBillingStates(): Promise<void> {
  // Prints the redacted preflight line once the target is accepted.
  const databaseUrl = getDevelopmentDatabaseUrl();
  // Loaded only now: `@church/db`'s entry validates the server environment.
  const schema = await import('@church/db');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { runSeedRecipe } = await import('../recipe');
  const { createBillingStatesRecipe } = await import(
    '../recipes/billing-states'
  );
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const { churches } = await runSeedRecipe({
      db: drizzle(pool, { schema }),
      recipe: createBillingStatesRecipe({}),
    });
    console.log(`${COMMAND} complete; each Owner signs in as:`);
    for (const [state, { church, owner }] of Object.entries(churches)) {
      console.log(
        `  ${state.padEnd(22)} ${church.slug.padEnd(24)} ${owner.email}`,
      );
    }
    console.log(`  Password: ${SEED_PERSONA_PASSWORD}`);
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  loadBillingStates().catch((error: unknown) => {
    console.error(`${COMMAND} failed:`, error);
    process.exitCode = 1;
  });
}
