import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const MIGRATIONS = join(import.meta.dirname, '../../src/migrations');
const MIGRATION_TAG = '0124_provisional_terms';
const scratchName = `provisional_terms_migration_${process.pid}`;

let admin: pg.Client;
let scratch: pg.Client;
let folder: string;

function scratchUrls() {
  const url = new URL(getIntegrationDatabaseUrl());
  const scratchUrl = new URL(url);
  url.pathname = '/postgres';
  scratchUrl.pathname = `/${scratchName}`;
  return { admin: url.toString(), scratch: scratchUrl.toString() };
}

async function applyMigration() {
  for (const statement of readFileSync(
    join(MIGRATIONS, `${MIGRATION_TAG}.sql`),
    'utf8',
  ).split('--> statement-breakpoint')) {
    await scratch.query(statement);
  }
}

beforeAll(async () => {
  const urls = scratchUrls();
  admin = new pg.Client({ connectionString: urls.admin });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: urls.scratch });
  await scratch.connect();

  // A migrations copy whose journal stops before the provisional Terms.
  folder = mkdtempSync(join(tmpdir(), 'provisional-terms-migration-'));
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === MIGRATION_TAG,
  );
  if (index < 0) throw new Error(`Missing migration: ${MIGRATION_TAG}`);
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  await migrate(drizzle(scratch), { migrationsFolder: folder });
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const ANNOUNCED_AT = '2026-01-01T00:00:00.000Z';

async function termsRows() {
  const { rows } = await scratch.query(
    `SELECT version, announced_at AS "announcedAt", effective_from AS "effectiveFrom"
     FROM terms_version ORDER BY version`,
  );
  return rows;
}

// The cases run in order: an empty table first, then the same one again.
describe(`migration ${MIGRATION_TAG}`, () => {
  it('writes the provisional Terms of Use, version 1, effective at once', async () => {
    const before = Date.now();

    await applyMigration();

    const rows = await termsRows();
    expect(rows.map(({ version }) => version)).toEqual(['1']);
    const [{ announcedAt, effectiveFrom }] = rows;
    expect(effectiveFrom.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(effectiveFrom.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(announcedAt).toEqual(effectiveFrom);
  });

  it('leaves existing rows alone, and running it again changes nothing', async () => {
    await scratch.query(
      `INSERT INTO terms_version (version, announced_at, effective_from) VALUES ('2', $1, $1)`,
      [ANNOUNCED_AT],
    );
    const first = await termsRows();

    await applyMigration();

    expect(await termsRows()).toEqual(first);
    expect(first).toHaveLength(2);
  });

  it('writes no Terms acceptance: a Module already on needs none', async () => {
    const { rows } = await scratch.query('SELECT * FROM terms_acceptance');

    expect(rows).toEqual([]);
  });
});
