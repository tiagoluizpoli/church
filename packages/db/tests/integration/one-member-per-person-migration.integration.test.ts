import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const MIGRATIONS = join(import.meta.dirname, '../../src/migrations');
const scratchName = `one_member_per_person_${process.pid}`;

// Found by name, so generating the files again under new numbers needs no edit.
const MERGE = /^\d{4}_one_member_per_person_merge$/;
const INDEX = /^\d{4}_one_member_per_person_index$/;

const semente = '34000000-0000-4000-8000-00000000001a';
const videira = '34000000-0000-4000-8000-00000000001b';

const FIRST = '2026-01-01T12:00:00.000Z';
const LATER = '2026-02-01T12:00:00.000Z';
const LAST = '2026-03-01T12:00:00.000Z';

let admin: pg.Client;
let scratch: pg.Client;
let folder: string;

/** The SQL of one migration, statement by statement, as the migrator runs it. */
async function runMigration(name: RegExp) {
  const file = readdirSync(MIGRATIONS).find((entry) =>
    name.test(entry.replace('.sql', '')),
  );
  if (!file) throw new Error(`Missing migration: ${name}`);
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  for (const statement of sql.split('--> statement-breakpoint')) {
    await scratch.query(statement);
  }
}

interface MemberRow {
  id: string;
  church: string;
  user: string;
  at: string;
  opened: string | null;
}

async function seedMembers(rows: MemberRow[]) {
  for (const { id, church, user, at, opened } of rows) {
    await scratch.query(
      `INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2) ON CONFLICT DO NOTHING`,
      [user, `${user}@merge.test`],
    );
    await scratch.query(
      `INSERT INTO member (id, organization_id, user_id, created_at, last_opened_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, church, user, at, opened],
    );
  }
}

async function members(): Promise<MemberRow[]> {
  const { rows } = await scratch.query(
    `SELECT id, organization_id AS church, user_id AS "user", created_at AS at,
            last_opened_at AS opened
     FROM member ORDER BY id`,
  );
  return rows.map((row) => ({
    ...row,
    at: row.at.toISOString(),
    opened: row.opened?.toISOString() ?? null,
  }));
}

beforeAll(async () => {
  const url = new URL(getIntegrationDatabaseUrl());
  const scratchUrl = new URL(url);
  url.pathname = '/postgres';
  scratchUrl.pathname = `/${scratchName}`;
  admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: scratchUrl.toString() });
  await scratch.connect();

  // A migrations copy whose journal stops before the merge.
  folder = mkdtempSync(join(tmpdir(), 'one-member-per-person-'));
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(({ tag }: { tag: string }) =>
    MERGE.test(tag),
  );
  if (index < 0) throw new Error('Missing migration: the merge');
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  await migrate(drizzle(scratch), { migrationsFolder: folder });

  for (const id of [semente, videira]) {
    await scratch.query(
      'INSERT INTO organization (id, name, slug, created_at) VALUES ($1::uuid, $1::text, $1, now())',
      [id],
    );
    await scratch.query('INSERT INTO church (id) VALUES ($1)', [id]);
  }
});

// Each case plants its rows and migrates them in one transaction, then undoes it.
beforeEach(async () => {
  await scratch.query('BEGIN');
});
afterEach(async () => {
  await scratch.query('ROLLBACK');
});

afterAll(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe('the merge of double members', () => {
  const ana = { church: semente, user: 'ana' };

  it.each([
    [
      'two rows, the newer one opened last',
      [
        { ...ana, id: 'a-2', at: FIRST, opened: FIRST },
        { ...ana, id: 'a-1', at: LATER, opened: LAST },
      ],
      { ...ana, id: 'a-2', at: FIRST, opened: LAST },
    ],
    [
      'two rows, only the oldest ever opened',
      [
        { ...ana, id: 'a-1', at: FIRST, opened: LATER },
        { ...ana, id: 'a-2', at: LATER, opened: null },
      ],
      { ...ana, id: 'a-1', at: FIRST, opened: LATER },
    ],
    [
      'three rows, the middle one opened last',
      [
        { ...ana, id: 'a-1', at: LAST, opened: null },
        { ...ana, id: 'a-2', at: LATER, opened: LAST },
        { ...ana, id: 'a-3', at: FIRST, opened: LATER },
      ],
      { ...ana, id: 'a-3', at: FIRST, opened: LAST },
    ],
    [
      'three rows, none ever opened, two joined at once',
      [
        { ...ana, id: 'a-3', at: LATER, opened: null },
        { ...ana, id: 'a-2', at: FIRST, opened: null },
        { ...ana, id: 'a-1', at: FIRST, opened: null },
      ],
      { ...ana, id: 'a-1', at: FIRST, opened: null },
    ],
  ])('keeps the oldest of %s, with the latest opening', async (_, rows, kept) => {
    await seedMembers(rows);

    await runMigration(MERGE);
    await runMigration(INDEX);

    expect(await members()).toEqual([kept]);
  });

  it('touches nobody else: another Church of the person, another person', async () => {
    const others = [
      { id: 'x-1', church: videira, user: 'ana', at: LAST, opened: null },
      { id: 'x-2', church: semente, user: 'bia', at: LATER, opened: LATER },
      { id: 'x-3', church: videira, user: 'bia', at: FIRST, opened: null },
    ];
    await seedMembers([
      { ...ana, id: 'a-1', at: FIRST, opened: null },
      { ...ana, id: 'a-2', at: LATER, opened: LAST },
      ...others,
    ]);

    await runMigration(MERGE);

    expect(await members()).toEqual([
      { ...ana, id: 'a-1', at: FIRST, opened: LAST },
      ...others,
    ]);
  });

  it('refuses a second row afterwards, and allows one in another Church', async () => {
    await seedMembers([{ ...ana, id: 'a-1', at: FIRST, opened: null }]);
    await runMigration(MERGE);
    await runMigration(INDEX);

    await seedMembers([
      { ...ana, id: 'v-1', church: videira, at: LATER, opened: null },
    ]);
    await expect(
      seedMembers([{ ...ana, id: 'a-2', at: LATER, opened: null }]),
    ).rejects.toThrow(/member_organization_user_idx/);
  });
});
