import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { getDevelopmentDatabaseUrl } from '@church/db/development-database-url';
import pg from 'pg';
import { z } from 'zod';
import { SEED_PERSONA_PASSWORD } from '../blueprints/credentials';
import type { PilotChurchPeople } from '../blueprints/pilot-church';

const COMMAND = 'db:seed:pilot-church';
const PEOPLE_FILE = 'pilot-church-people.json';
const namesSchema = z.array(z.string().trim().min(1));

/**
 * The real people's names, `{ "<Ministry>": { "leaders": ["<name>"], "volunteers": ["<name>"] } }`, from the shared Git
 * directory beside `church-shared.env`: every worktree reads it and no commit can hold it.
 */
function readPeople(): PilotChurchPeople {
  const gitDirectory = execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8' },
  ).trim();
  const path = join(gitDirectory, PEOPLE_FILE);
  if (!existsSync(path)) {
    console.log(`${COMMAND} no ${path}: loading the ChurchAdmin only`);
    return {};
  }
  return z
    .record(
      z.string(),
      z.object({ leaders: namesSchema, volunteers: namesSchema }),
    )
    .parse(JSON.parse(readFileSync(path, 'utf8')));
}

/**
 * `bun run db:seed:pilot-church`: adds Igreja da Restauração to this
 * worktree's development database beside the development graph, or replaces
 * it; nothing else is touched. `db:seed:pilot-church:deployed` loads the
 * deployed pilot site instead (docs/operations/deployments.md): the process
 * environment names it, and any other database is refused.
 */
async function loadPilotChurch(): Promise<void> {
  const { values } = parseArgs({ options: { deployed: { type: 'boolean' } } });
  // Prints the redacted preflight line once the target is accepted.
  const developmentUrl = values.deployed ? null : getDevelopmentDatabaseUrl();
  const people = readPeople();
  // Loaded only now: `@church/db`'s entry validates the server environment.
  const schema = await import('@church/db');
  const { env } = await import('@church/env/server');
  const { S3ObjectStorage } = await import('@lunalabs/file-storage');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { runSeedRecipe } = await import('../recipe');
  const { createPilotChurchRecipe } = await import('../recipes/pilot-church');
  const objectStorage = new S3ObjectStorage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    publicUrl: env.STORAGE_PUBLIC_URL,
  });
  const pool = new pg.Pool({
    connectionString: developmentUrl ?? env.DATABASE_URL,
    max: 1,
  });
  try {
    if (values.deployed) {
      const { assertConnectedTo, CONNECTED_IDENTITY_QUERY } = await import(
        '../../src/scripts/connected-environment'
      );
      const { rows } = await pool.query(CONNECTED_IDENTITY_QUERY);
      assertConnectedTo({
        requested: 'pilot',
        connected: { environment: env.CHURCH_ENVIRONMENT, ...rows[0] },
      });
    }
    const { church, adminEmail } = await runSeedRecipe({
      db: drizzle(pool, { schema }),
      recipe: createPilotChurchRecipe({ objectStorage, people }),
    });
    console.log(`${COMMAND} complete: Church ${church.slug}`);
    console.log(`  ChurchAdmin  ${adminEmail}`);
    const count = Object.values(people).flatMap((team) => [
      ...team.leaders,
      ...team.volunteers,
    ]).length;
    console.log(`  People       ${count}, as first.last@ the same domain`);
    console.log(`  Password     ${SEED_PERSONA_PASSWORD}`);
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  loadPilotChurch().catch((error: unknown) => {
    console.error(`${COMMAND} failed:`, error);
    process.exitCode = 1;
  });
}
