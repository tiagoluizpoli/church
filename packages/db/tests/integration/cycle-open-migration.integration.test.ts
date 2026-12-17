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
const RENAME_VALUE = /^\d{4}_cycle_state_open$/;

const church = '36000000-0000-4000-8000-00000000000a';
const draft = '36000000-0000-4000-8000-0000000000c1';
const sent = '36000000-0000-4000-8000-0000000000c2';
const pastSent = '36000000-0000-4000-8000-0000000000c3';
const pastNeverSent = '36000000-0000-4000-8000-0000000000c4';

interface JournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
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
const folders: string[] = [];

async function createScratch(suffix: string): Promise<pg.Client> {
  const name = `cycle_open_${suffix}_${process.pid}`;
  await dropDatabase({ admin, database: name });
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  scratches.push({ name, client });
  return client;
}

/** A copy of the migrations whose journal is changed by `edit`. */
function migrationsCopy(edit: (journal: Journal, folder: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), 'cycle-open-migration-'));
  folders.push(folder);
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal: Journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  edit(journal, folder);
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

/** The migrations up to, not including, the renamed value: #1543's five on top. */
function beforeTheRename() {
  return migrationsCopy((journal) => {
    const index = journal.entries.findIndex(({ tag }) =>
      RENAME_VALUE.test(tag),
    );
    if (index < 0) throw new Error('Missing migration: the renamed value');
    journal.entries = journal.entries.slice(0, index);
  });
}

/** Every migration, then one that fails. */
function withAFailingMigrationAfter() {
  return migrationsCopy((journal, folder) => {
    const last = journal.entries.at(-1);
    if (!last) throw new Error('Empty journal');
    const tag = '9999_fails';
    writeFileSync(join(folder, `${tag}.sql`), 'SELECT 1 / 0;');
    journal.entries.push({
      ...last,
      idx: last.idx + 1,
      when: last.when + 1,
      tag,
    });
  });
}

/** A Church with a Cycle in every state, written in the older schema's words. */
async function seedCycles(client: pg.Client) {
  await client.query(
    `INSERT INTO organization (id, name, slug, created_at) VALUES ($1, 'Igreja Semente', $2, now())`,
    [church, church],
  );
  await client.query('INSERT INTO church (id) VALUES ($1)', [church]);
  for (const [id, name, start, end, state, hasBeenSent] of [
    [draft, 'Rascunho', '2027-01-01', '2027-01-31', 'draft', false],
    [sent, 'Enviado', '2026-12-01', '2026-12-31', 'sent', true],
    [pastSent, 'Passado enviado', '2026-10-01', '2026-10-31', 'past', true],
    [pastNeverSent, 'Passado', '2026-09-01', '2026-09-30', 'past', false],
  ] as const) {
    await client.query(
      `INSERT INTO cycle (id, church_id, name, start_date, end_date, state, has_been_sent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, church, name, start, end, state, hasBeenSent],
    );
  }
}

interface CycleRow {
  id: string;
  name: string;
  dates: string;
  state: string;
  history: boolean;
}

async function cycles(client: pg.Client, history: string) {
  const { rows } = await client.query(
    `SELECT id, name, start_date::text || ' ' || end_date::text AS dates,
       state::text AS state, ${history} AS history
     FROM cycle ORDER BY id`,
  );
  return rows as CycleRow[];
}

const cycle = (
  id: string,
  name: string,
  dates: string,
  state: string,
  history: boolean,
) => ({ id, name, dates, state, history });

beforeAll(async () => {
  const url = new URL(getIntegrationDatabaseUrl());
  url.pathname = '/postgres';
  admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
});

afterAll(async () => {
  for (const { name, client } of scratches) {
    await client.end();
    await dropDatabase({ admin, database: name });
  }
  await admin?.end();
  for (const folder of folders)
    rmSync(folder, { recursive: true, force: true });
});

describe('opening replaces sending in the stored Cycles', () => {
  it('keeps every Cycle’s dates, state and history through drizzle’s migrator', async () => {
    const client = await createScratch('states');
    await migrate(drizzle(client), { migrationsFolder: beforeTheRename() });
    await seedCycles(client);

    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });

    expect(await cycles(client, 'has_been_opened')).toEqual([
      cycle(draft, 'Rascunho', '2027-01-01 2027-01-31', 'draft', false),
      cycle(sent, 'Enviado', '2026-12-01 2026-12-31', 'open', true),
      cycle(pastSent, 'Passado enviado', '2026-10-01 2026-10-31', 'past', true),
      cycle(pastNeverSent, 'Passado', '2026-09-01 2026-09-30', 'past', false),
    ]);
    const { rows } = await client.query(
      'SELECT unnest(enum_range(NULL::cycle_state))::text AS value',
    );
    expect(rows.map(({ value }) => value)).toEqual(['draft', 'open', 'past']);
  });

  it('passes on an empty database', async () => {
    const client = await createScratch('empty');

    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });

    expect(await cycles(client, 'has_been_opened')).toEqual([]);
  });

  it('rolls everything back when a later migration fails, so the old value stays', async () => {
    const client = await createScratch('rollback');
    await migrate(drizzle(client), { migrationsFolder: beforeTheRename() });
    await seedCycles(client);

    await expect(
      migrate(drizzle(client), {
        migrationsFolder: withAFailingMigrationAfter(),
      }),
    ).rejects.toThrow();

    expect(await cycles(client, 'has_been_sent')).toEqual([
      cycle(draft, 'Rascunho', '2027-01-01 2027-01-31', 'draft', false),
      cycle(sent, 'Enviado', '2026-12-01 2026-12-31', 'sent', true),
      cycle(pastSent, 'Passado enviado', '2026-10-01 2026-10-31', 'past', true),
      cycle(pastNeverSent, 'Passado', '2026-09-01 2026-09-30', 'past', false),
    ]);
  });
});
