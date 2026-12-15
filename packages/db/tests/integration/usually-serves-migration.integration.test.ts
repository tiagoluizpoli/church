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
const FIRST_TAG = '0098_usually_serves_copy';
const scratchName = `church_usually_serves_${process.pid}`;

const churchA = '32000000-0000-4000-8000-00000000000a';
const churchB = '32000000-0000-4000-8000-00000000000b';
const ministries = {
  a: '32000000-0000-4000-8000-0000000000a1',
  b: '32000000-0000-4000-8000-0000000000b1',
};
const templates = {
  a: '32000000-0000-4000-8000-0000000001a0',
  b: '32000000-0000-4000-8000-0000000001b0',
};
const blocks = {
  aServed: '32000000-0000-4000-8000-0000000002a1',
  aNotServed: '32000000-0000-4000-8000-0000000002a2',
  aNeverSet: '32000000-0000-4000-8000-0000000002a3',
  bServed: '32000000-0000-4000-8000-0000000002b1',
  bNotServed: '32000000-0000-4000-8000-0000000002b2',
};
const setups = {
  aServed: '32000000-0000-4000-8000-0000000003a1',
  aNotServed: '32000000-0000-4000-8000-0000000003a2',
  bServed: '32000000-0000-4000-8000-0000000003b1',
  bNotServed: '32000000-0000-4000-8000-0000000003b2',
};
const servedSplit = { kind: 'equal', count: 2 };
const servedHeadcounts = [
  {
    shiftIndex: 1,
    sectorId: '32000000-0000-4000-8000-000000000501',
    roleId: '32000000-0000-4000-8000-000000000601',
    peopleNeeded: 3,
  },
];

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

interface SeedChurchInput {
  church: string;
  ministry: string;
  template: string;
  blockIds: string[];
}

async function seedChurch({
  church,
  ministry,
  template,
  blockIds,
}: SeedChurchInput) {
  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [church, 'Church', church],
  );
  await scratch.query('INSERT INTO church (id) VALUES ($1)', [church]);
  await scratch.query(
    'INSERT INTO ministry (id, church_id, name) VALUES ($1, $2, $3)',
    [ministry, church, 'Ministry'],
  );
  await scratch.query(
    `INSERT INTO event_template (id, church_id, name, recurrence)
     VALUES ($1, $2, 'Sunday', '{"kind":"weekly","weekdays":[0]}')`,
    [template, church],
  );
  for (const [index, blockId] of blockIds.entries()) {
    await scratch.query(
      `INSERT INTO template_time_block (id, church_id, template_id, label, start_time, end_time, "order")
       VALUES ($1, $2, $3, $4, '09:00', '10:00', $5)`,
      [blockId, church, template, `Block ${index}`, index],
    );
  }
}

interface SeedSetupInput {
  id: string;
  church: string;
  ministry: string;
  block: string;
  serves: boolean;
  /** A "no" saved before d8e433576, which could keep its headcounts. */
  keepsHeadcounts?: boolean;
}

async function seedSetup({
  id,
  church,
  ministry,
  block,
  serves,
  keepsHeadcounts = false,
}: SeedSetupInput) {
  await scratch.query(
    `INSERT INTO usual_setup (id, church_id, ministry_id, source_template_time_block_id, serves, shift_split, headcounts)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      church,
      ministry,
      block,
      serves,
      JSON.stringify(serves ? servedSplit : { kind: 'equal', count: 1 }),
      JSON.stringify(serves || keepsHeadcounts ? servedHeadcounts : []),
    ],
  );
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
  folder = mkdtempSync(join(tmpdir(), 'usually-serves-'));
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

  await seedChurch({
    church: churchA,
    ministry: ministries.a,
    template: templates.a,
    blockIds: [blocks.aServed, blocks.aNotServed, blocks.aNeverSet],
  });
  await seedChurch({
    church: churchB,
    ministry: ministries.b,
    template: templates.b,
    blockIds: [blocks.bServed, blocks.bNotServed],
  });
  for (const setup of [
    {
      id: setups.aServed,
      church: churchA,
      ministry: ministries.a,
      block: blocks.aServed,
      serves: true,
    },
    {
      id: setups.aNotServed,
      church: churchA,
      ministry: ministries.a,
      block: blocks.aNotServed,
      serves: false,
    },
    {
      id: setups.bServed,
      church: churchB,
      ministry: ministries.b,
      block: blocks.bServed,
      serves: true,
    },
    {
      id: setups.bNotServed,
      church: churchB,
      ministry: ministries.b,
      block: blocks.bNotServed,
      serves: false,
      keepsHeadcounts: true,
    },
  ]) {
    await seedSetup(setup);
  }

  await migrate(drizzle(scratch), { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe('the move of the usual serves answer to Core', () => {
  it('copies every yes and no answer, in every Church, and leaves never set up blocks without a row', async () => {
    const { rows } = await scratch.query(
      `SELECT church_id AS "churchId", ministry_id AS "ministryId",
         template_time_block_id AS "blockId", serves
       FROM usually_serves ORDER BY template_time_block_id`,
    );
    expect(rows).toEqual([
      {
        churchId: churchA,
        ministryId: ministries.a,
        blockId: blocks.aServed,
        serves: true,
      },
      {
        churchId: churchA,
        ministryId: ministries.a,
        blockId: blocks.aNotServed,
        serves: false,
      },
      {
        churchId: churchB,
        ministryId: ministries.b,
        blockId: blocks.bServed,
        serves: true,
      },
      {
        churchId: churchB,
        ministryId: ministries.b,
        blockId: blocks.bNotServed,
        serves: false,
      },
    ]);
  });

  it('keeps the served Usual setup rows with their staffing and removes the not served ones, an old one holding headcounts included', async () => {
    const { rows } = await scratch.query(
      `SELECT id, shift_split AS "shiftSplit", headcounts
       FROM usual_setup ORDER BY id`,
    );
    expect(rows).toEqual([
      {
        id: setups.aServed,
        shiftSplit: servedSplit,
        headcounts: servedHeadcounts,
      },
      {
        id: setups.bServed,
        shiftSplit: servedSplit,
        headcounts: servedHeadcounts,
      },
    ]);
  });

  it('drops the serves column from the Usual setup table', async () => {
    const { rows } = await scratch.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'usual_setup' AND column_name = 'serves'`,
    );
    expect(rows).toEqual([]);
  });

  it('removes the answers with their block or their Ministry', async () => {
    await scratch.query('DELETE FROM template_time_block WHERE id = $1', [
      blocks.aNotServed,
    ]);
    await scratch.query('DELETE FROM ministry WHERE id = $1', [ministries.b]);
    const { rows } = await scratch.query(
      'SELECT template_time_block_id AS "blockId" FROM usually_serves ORDER BY template_time_block_id',
    );
    expect(rows).toEqual([{ blockId: blocks.aServed }]);
  });
});
