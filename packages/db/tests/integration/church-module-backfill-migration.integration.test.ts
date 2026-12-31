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
const MIGRATION_TAG = '0117_church_module_backfill';
const scratchName = `church_module_backfill_migration_${process.pid}`;

const churches = {
  withoutRow: '31000000-0000-4000-8000-000000000001',
  alsoWithoutRow: '31000000-0000-4000-8000-000000000002',
  alreadyOff: '31000000-0000-4000-8000-000000000003',
};
const ALREADY_OFF_AT = '2026-01-01T00:00:00.000Z';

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

async function moduleRows() {
  const { rows } = await scratch.query(
    'SELECT church_id AS "churchId", module, is_on AS "isOn", changed_at AS "changedAt" FROM church_module ORDER BY church_id, module',
  );
  return rows;
}

async function insertChurch(id: string) {
  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [id, 'Church', id],
  );
  await scratch.query('INSERT INTO church (id) VALUES ($1)', [id]);
}

beforeAll(async () => {
  const urls = scratchUrls();
  admin = new pg.Client({ connectionString: urls.admin });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: urls.scratch });
  await scratch.connect();

  // A migrations copy whose journal stops before the backfill.
  folder = mkdtempSync(join(tmpdir(), 'church-module-backfill-migration-'));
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

// The cases run in order: the empty database first, then the same one with Churches.
describe(`migration ${MIGRATION_TAG}`, () => {
  it('passes on an empty database and writes nothing', async () => {
    await applyMigration();
    expect(await moduleRows()).toEqual([]);
  });

  it('writes one Volunteer Scheduling row, on, for every Church that has none', async () => {
    await insertChurch(churches.withoutRow);
    await insertChurch(churches.alsoWithoutRow);
    await insertChurch(churches.alreadyOff);
    await scratch.query(
      `INSERT INTO church_module (church_id, module, is_on, changed_at)
       VALUES ($1, 'scheduling', false, $2)`,
      [churches.alreadyOff, ALREADY_OFF_AT],
    );
    const before = Date.now();

    await applyMigration();

    const rows = await moduleRows();
    expect(
      rows.map(({ churchId, module, isOn }) => ({ churchId, module, isOn })),
    ).toEqual([
      { churchId: churches.withoutRow, module: 'scheduling', isOn: true },
      { churchId: churches.alsoWithoutRow, module: 'scheduling', isOn: true },
      { churchId: churches.alreadyOff, module: 'scheduling', isOn: false },
    ]);
    for (const row of rows.slice(0, 2)) {
      expect(row.changedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    }
  });

  it('leaves an existing row alone, and running it again changes nothing', async () => {
    const first = await moduleRows();
    expect(first[2].changedAt.toISOString()).toBe(ALREADY_OFF_AT);

    await applyMigration();

    expect(await moduleRows()).toEqual(first);
  });
});
