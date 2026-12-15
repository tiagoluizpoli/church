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
const FIRST_TAG = '0101_actually_serves_copy';
const scratchName = `church_actually_serves_${process.pid}`;

const churchA = '33000000-0000-4000-8000-00000000000a';
const churchB = '33000000-0000-4000-8000-00000000000b';
const ministries = {
  a1: '33000000-0000-4000-8000-0000000000a1',
  a2: '33000000-0000-4000-8000-0000000000a2',
  b1: '33000000-0000-4000-8000-0000000000b1',
};
const events = {
  a: '33000000-0000-4000-8000-0000000001a0',
  b: '33000000-0000-4000-8000-0000000001b0',
};
const blocks = {
  a1: '33000000-0000-4000-8000-0000000002a1',
  a2: '33000000-0000-4000-8000-0000000002a2',
  b1: '33000000-0000-4000-8000-0000000002b1',
  b2: '33000000-0000-4000-8000-0000000002b2',
};
const participations = {
  a1: '33000000-0000-4000-8000-0000000003a1',
  a2: '33000000-0000-4000-8000-0000000003a2',
  b1: '33000000-0000-4000-8000-0000000003b1',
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

interface SeedChurchInput {
  church: string;
  ministryIds: string[];
  event: string;
  blockIds: string[];
}

async function seedChurch({
  church,
  ministryIds,
  event,
  blockIds,
}: SeedChurchInput) {
  await scratch.query(
    'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
    [church, 'Church', church],
  );
  await scratch.query('INSERT INTO church (id) VALUES ($1)', [church]);
  for (const [index, ministry] of ministryIds.entries()) {
    await scratch.query(
      'INSERT INTO ministry (id, church_id, name) VALUES ($1, $2, $3)',
      [ministry, church, `Ministry ${index}`],
    );
  }
  await scratch.query(
    `INSERT INTO cycle (id, church_id, name, start_date, end_date)
     VALUES ($1, $1, 'Cycle', '2026-11-01', '2026-12-01')`,
    [church],
  );
  await scratch.query(
    `INSERT INTO event (id, church_id, cycle_id, title, start, "end")
     VALUES ($1, $2, $2, 'Service', '2026-11-08T09:00Z', '2026-11-08T12:00Z')`,
    [event, church],
  );
  for (const blockId of blockIds) {
    await scratch.query(
      `INSERT INTO event_time_block (id, church_id, event_id, start_time, end_time)
       VALUES ($1, $2, $3, '2026-11-08T09:00Z', '2026-11-08T12:00Z')`,
      [blockId, church, event],
    );
  }
}

interface SeedParticipationInput {
  id: string;
  church: string;
  ministry: string;
  event: string;
  blockIds: string[];
}

async function seedParticipation({
  id,
  church,
  ministry,
  event,
  blockIds,
}: SeedParticipationInput) {
  await scratch.query(
    `INSERT INTO ministry_participation (id, church_id, ministry_id, event_id)
     VALUES ($1, $2, $3, $4)`,
    [id, church, ministry, event],
  );
  for (const blockId of blockIds) {
    await scratch.query(
      `INSERT INTO participation_event_time_block_inclusion (church_id, participation_id, event_time_block_id)
       VALUES ($1, $2, $3)`,
      [church, id, blockId],
    );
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

  // A migrations copy whose journal stops before the copy.
  folder = mkdtempSync(join(tmpdir(), 'actually-serves-'));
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
    ministryIds: [ministries.a1, ministries.a2],
    event: events.a,
    blockIds: [blocks.a1, blocks.a2],
  });
  await seedChurch({
    church: churchB,
    ministryIds: [ministries.b1],
    event: events.b,
    blockIds: [blocks.b1, blocks.b2],
  });
  await seedParticipation({
    id: participations.a1,
    church: churchA,
    ministry: ministries.a1,
    event: events.a,
    blockIds: [blocks.a1, blocks.a2],
  });
  await seedParticipation({
    id: participations.a2,
    church: churchA,
    ministry: ministries.a2,
    event: events.a,
    blockIds: [blocks.a2],
  });
  await seedParticipation({
    id: participations.b1,
    church: churchB,
    ministry: ministries.b1,
    event: events.b,
    blockIds: [blocks.b1],
  });

  await migrate(drizzle(scratch), { migrationsFolder: MIGRATIONS });
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe('the move of the served Event blocks to Core', () => {
  it('copies every inclusion to its Ministry and block, in every Church', async () => {
    const { rows } = await scratch.query(
      `SELECT church_id AS "churchId", ministry_id AS "ministryId",
         event_time_block_id AS "blockId"
       FROM actually_serves ORDER BY ministry_id, event_time_block_id`,
    );
    expect(rows).toEqual([
      { churchId: churchA, ministryId: ministries.a1, blockId: blocks.a1 },
      { churchId: churchA, ministryId: ministries.a1, blockId: blocks.a2 },
      { churchId: churchA, ministryId: ministries.a2, blockId: blocks.a2 },
      { churchId: churchB, ministryId: ministries.b1, blockId: blocks.b1 },
    ]);
  });

  it('drops the inclusion table and keeps the participations', async () => {
    const { rows: tables } = await scratch.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_name = 'participation_event_time_block_inclusion'`,
    );
    expect(tables).toEqual([]);
    const { rows: kept } = await scratch.query(
      'SELECT id FROM ministry_participation ORDER BY id',
    );
    expect(kept).toEqual([
      { id: participations.a1 },
      { id: participations.a2 },
      { id: participations.b1 },
    ]);
  });

  it('keeps one row per Ministry and block', async () => {
    await expect(
      scratch.query(
        `INSERT INTO actually_serves (ministry_id, event_time_block_id, church_id)
         VALUES ($1, $2, $3)`,
        [ministries.a1, blocks.a1, churchA],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it('removes the rows with their block or their Ministry', async () => {
    await scratch.query('DELETE FROM event_time_block WHERE id = $1', [
      blocks.a1,
    ]);
    await scratch.query('DELETE FROM ministry WHERE id = $1', [ministries.b1]);
    const { rows } = await scratch.query(
      `SELECT ministry_id AS "ministryId", event_time_block_id AS "blockId"
       FROM actually_serves ORDER BY ministry_id, event_time_block_id`,
    );
    expect(rows).toEqual([
      { ministryId: ministries.a1, blockId: blocks.a2 },
      { ministryId: ministries.a2, blockId: blocks.a2 },
    ]);
  });
});
