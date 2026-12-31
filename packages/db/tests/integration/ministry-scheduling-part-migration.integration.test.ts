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

// Found by name, so generating the files again under new numbers needs no edit.
const ADD_COLUMNS = /^\d{4}_ministry_scheduling_part$/;

const church = '37000000-0000-4000-8000-00000000000a';
const ministries = {
  noRow: '37000000-0000-4000-8000-0000000000a1',
  allIn: '37000000-0000-4000-8000-0000000000a2',
  renamed: '37000000-0000-4000-8000-0000000000a3',
  archivedNoRow: '37000000-0000-4000-8000-0000000000a4',
  archivedRenamed: '37000000-0000-4000-8000-0000000000a5',
};

interface JournalEntry {
  tag: string;
}

interface Journal {
  entries: JournalEntry[];
}

interface Scratch {
  name: string;
  client: pg.Client;
}

let admin: pg.Client;
const scratches: Scratch[] = [];
let folder: string;

async function createScratch(suffix: string): Promise<pg.Client> {
  const name = `ministry_scheduling_part_${suffix}_${process.pid}`;
  await dropDatabase({ admin, database: name });
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  scratches.push({ name, client });
  return client;
}

/** A copy of the migrations whose journal stops before the new columns. */
function beforeTheNewColumns() {
  const copy = mkdtempSync(join(tmpdir(), 'ministry-scheduling-part-'));
  cpSync(MIGRATIONS, copy, { recursive: true });
  const journalPath = join(copy, 'meta/_journal.json');
  const journal: Journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(({ tag }) => ADD_COLUMNS.test(tag));
  if (index < 0) throw new Error('Missing migration: the new columns');
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  return copy;
}

const partColumns = `SELECT ministry_id AS "ministryId", church_id AS "churchId",
   default_direction AS "direction", event_group_catch_all_name AS "catchAllName",
   stop_requested_at AS "stopRequestedAt", prep_minutes AS "prepMinutes",
   wrap_up_minutes AS "wrapUpMinutes"
 FROM ministry_scheduling_settings ORDER BY ministry_id`;

let seeded: pg.Client;
let empty: pg.Client;

beforeAll(async () => {
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = '/postgres';
  admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  folder = beforeTheNewColumns();

  seeded = await createScratch('seeded');
  await migrate(drizzle(seeded), { migrationsFolder: folder });
  await seeded.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [church, 'Church', church],
  );
  await seeded.query('INSERT INTO church (id) VALUES ($1)', [church]);
  for (const [id, name, archived] of [
    [ministries.noRow, 'No row', false],
    [ministries.allIn, 'All in', false],
    [ministries.renamed, 'Renamed', false],
    [ministries.archivedNoRow, 'Archived', true],
    [ministries.archivedRenamed, 'Archived renamed', true],
  ] as const) {
    await seeded.query(
      `INSERT INTO ministry (id, church_id, name, deleted_at)
       VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END)`,
      [id, church, name, archived],
    );
  }
  for (const [id, direction, catchAll] of [
    [ministries.allIn, 'all_in', null],
    [ministries.renamed, 'all_out', 'Especiais'],
    [ministries.archivedRenamed, 'all_in', 'Outros'],
  ] as const) {
    await seeded.query(
      `INSERT INTO ministry_scheduling_settings
         (ministry_id, church_id, default_direction, event_group_catch_all_name)
       VALUES ($1, $2, $3, $4)`,
      [id, church, direction, catchAll],
    );
  }
  await migrate(drizzle(seeded), { migrationsFolder: MIGRATIONS });

  empty = await createScratch('empty');
  await migrate(drizzle(empty), { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  for (const { name, client } of scratches) {
    await client.end();
    await dropDatabase({ admin, database: name });
  }
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe("the backfill of Scheduling's part of every Ministry", () => {
  it('gives every Ministry, archived included, a serving row with no Prep or Wrap-up time, keeping its saved values', async () => {
    const serving = { stopRequestedAt: null, prepMinutes: 0, wrapUpMinutes: 0 };
    const { rows } = await seeded.query(partColumns);
    expect(rows).toEqual([
      {
        ministryId: ministries.noRow,
        churchId: church,
        direction: 'all_out',
        catchAllName: null,
        ...serving,
      },
      {
        ministryId: ministries.allIn,
        churchId: church,
        direction: 'all_in',
        catchAllName: null,
        ...serving,
      },
      {
        ministryId: ministries.renamed,
        churchId: church,
        direction: 'all_out',
        catchAllName: 'Especiais',
        ...serving,
      },
      {
        ministryId: ministries.archivedNoRow,
        churchId: church,
        direction: 'all_out',
        catchAllName: null,
        ...serving,
      },
      {
        ministryId: ministries.archivedRenamed,
        churchId: church,
        direction: 'all_in',
        catchAllName: 'Outros',
        ...serving,
      },
    ]);
  });

  it('runs on an empty database and writes nothing', async () => {
    const { rows } = await empty.query(partColumns);
    expect(rows).toEqual([]);
  });
});
