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
const FIRST_TAG = '0095_ministry_scheduling_settings_copy';
const scratchName = `church_ministry_scheduling_settings_${process.pid}`;

const church = '31000000-0000-4000-8000-000000000001';
const ministries = {
  allIn: '31000000-0000-4000-8000-0000000000a1',
  renamed: '31000000-0000-4000-8000-0000000000a2',
  both: '31000000-0000-4000-8000-0000000000a3',
  defaults: '31000000-0000-4000-8000-0000000000a4',
  archivedAllIn: '31000000-0000-4000-8000-0000000000a5',
};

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

beforeAll(async () => {
  const urls = scratchUrls();
  admin = new pg.Client({ connectionString: urls.admin });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: urls.scratch });
  await scratch.connect();

  // A migrations copy whose journal stops before the copy.
  folder = mkdtempSync(join(tmpdir(), 'ministry-scheduling-settings-'));
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(
    (entry: { tag: string }) => entry.tag === FIRST_TAG,
  );
  if (index < 0) throw new Error(`Missing migration: ${FIRST_TAG}`);
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  await migrate(drizzle(scratch), { migrationsFolder: folder });

  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [church, 'Church', church],
  );
  await scratch.query('INSERT INTO church (id) VALUES ($1)', [church]);
  for (const [id, name, direction, catchAll, archived] of [
    [ministries.allIn, 'All in', 'all_in', null, false],
    [ministries.renamed, 'Renamed', 'all_out', 'Especiais', false],
    [ministries.both, 'Both', 'all_in', 'Outros', false],
    [ministries.defaults, 'Defaults', 'all_out', null, false],
    [ministries.archivedAllIn, 'Archived', 'all_in', null, true],
  ] as const) {
    await scratch.query(
      `INSERT INTO ministry (id, church_id, name, default_direction, event_group_catch_all_name, deleted_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END)`,
      [id, church, name, direction, catchAll, archived],
    );
  }

  await migrate(drizzle(scratch), { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe('the move of a Ministry Scheduling settings', () => {
  it('copies only the non-default values, archived Ministries included', async () => {
    const { rows } = await scratch.query(
      `SELECT ministry_id AS "ministryId", church_id AS "churchId",
         default_direction AS "direction",
         event_group_catch_all_name AS "catchAllName"
       FROM ministry_scheduling_settings ORDER BY ministry_id`,
    );
    expect(rows).toEqual([
      {
        ministryId: ministries.allIn,
        churchId: church,
        direction: 'all_in',
        catchAllName: null,
      },
      {
        ministryId: ministries.renamed,
        churchId: church,
        direction: 'all_out',
        catchAllName: 'Especiais',
      },
      {
        ministryId: ministries.both,
        churchId: church,
        direction: 'all_in',
        catchAllName: 'Outros',
      },
      {
        ministryId: ministries.archivedAllIn,
        churchId: church,
        direction: 'all_in',
        catchAllName: null,
      },
    ]);
  });

  it('drops both columns from the Ministry table', async () => {
    const { rows } = await scratch.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'ministry'
         AND column_name IN ('default_direction', 'event_group_catch_all_name')`,
    );
    expect(rows).toEqual([]);
  });

  it('removes the settings with their Ministry', async () => {
    await scratch.query('DELETE FROM ministry WHERE id = $1', [
      ministries.allIn,
    ]);
    const { rows } = await scratch.query(
      'SELECT 1 FROM ministry_scheduling_settings WHERE ministry_id = $1',
      [ministries.allIn],
    );
    expect(rows).toEqual([]);
  });
});
