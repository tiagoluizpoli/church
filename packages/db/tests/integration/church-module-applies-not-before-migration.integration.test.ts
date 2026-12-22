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
const MIGRATION_TAG = '0125_church_module_applies_not_before';
const scratchName = `church_module_applies_not_before_${process.pid}`;

const CHURCH = '32000000-0000-4000-8000-000000000001';
const ASKED = '2026-12-10T15:00:00.000Z';
const LATEST = '2027-01-02T03:00:00.000Z';
const MONTH_END = '2027-01-01T03:00:00.000Z';
const CHECK_VIOLATION = '23514';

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

/** Writes the waiting columns as given, as an update to the one row. */
const write = (sets: string, values: unknown[] = []) =>
  scratch.query(
    `UPDATE church_module SET ${sets} WHERE church_id = $1 AND module = 'scheduling'`,
    [CHURCH, ...values],
  );

/** What the previous application writes when a turn-off must wait. */
const previousAsks = () =>
  write('off_requested_at = $2, off_latest_at = $3', [ASKED, LATEST]);

/** What the previous application writes once nothing waits. */
const previousClears = () =>
  write('off_requested_at = NULL, off_latest_at = NULL');

async function storedRow() {
  const { rows } = await scratch.query(
    `SELECT off_requested_at AS "requestedAt", off_latest_at AS "latestAt",
       off_applies_not_before AS "appliesNotBefore"
     FROM church_module WHERE church_id = $1`,
    [CHURCH],
  );
  return rows[0];
}

beforeAll(async () => {
  const urls = scratchUrls();
  admin = new pg.Client({ connectionString: urls.admin });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: urls.scratch });
  await scratch.connect();

  // A migrations copy whose journal stops before the new column.
  folder = mkdtempSync(join(tmpdir(), 'church-module-applies-not-before-'));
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

  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [CHURCH, 'Church', CHURCH],
  );
  await scratch.query('INSERT INTO church (id) VALUES ($1)', [CHURCH]);
  await scratch.query(
    `INSERT INTO church_module (church_id, module, is_on, changed_at)
     VALUES ($1, 'scheduling', true, now())`,
    [CHURCH],
  );
  // A turn-off the previous application left waiting.
  await previousAsks();
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

// The cases run in order, on the one row.
describe(`migration ${MIGRATION_TAG}`, () => {
  it('keeps a turn-off the previous application left waiting, with nothing to apply before', async () => {
    await applyMigration();

    expect(await storedRow()).toEqual({
      requestedAt: new Date(ASKED),
      latestAt: new Date(LATEST),
      appliesNotBefore: null,
    });
  });

  it('accepts a month-end turn-off that applies no later than its latest time', async () => {
    await previousClears();
    await write(
      'off_requested_at = $2, off_latest_at = $3, off_applies_not_before = $4',
      [ASKED, LATEST, MONTH_END],
    );

    expect((await storedRow()).appliesNotBefore).toEqual(new Date(MONTH_END));
    await write('off_applies_not_before = $2', [LATEST]);
  });

  it('refuses one that would apply after its latest time', async () => {
    await expect(
      write('off_applies_not_before = $2', ['2027-01-02T03:00:00.001Z']),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('lets the previous application clear one it never wrote the column for, and ask again', async () => {
    await write('off_applies_not_before = $2', [MONTH_END]);

    await previousClears();
    expect(await storedRow()).toEqual({
      requestedAt: null,
      latestAt: null,
      appliesNotBefore: new Date(MONTH_END),
    });
    await previousAsks();
    expect((await storedRow()).latestAt).toEqual(new Date(LATEST));
  });

  it('still refuses what B1 refused: asked with no latest time, or waiting while off', async () => {
    await expect(write('off_latest_at = NULL')).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(write('is_on = false')).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
  });

  it('indexes the waiting turn-offs with when each may apply', async () => {
    const { rows } = await scratch.query(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'church_module_off_waiting_idx'`,
    );

    expect(rows.map(({ indexdef }) => indexdef)).toEqual([
      'CREATE INDEX church_module_off_waiting_idx ON public.church_module USING btree (off_latest_at, church_id, module, off_applies_not_before) WHERE (off_requested_at IS NOT NULL)',
    ]);
  });
});
