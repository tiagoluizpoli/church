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
  vi,
} from 'vitest';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const MIGRATIONS = join(import.meta.dirname, '../../src/migrations');
const scratchName = `ministry_leader_copy_${process.pid}`;

// Found by name, so generating the files again under new numbers needs no edit.
const COPY = /^\d{4}_ministry_leader_copy$/;
const DROP = /^\d{4}_ministry_access_level_drop$/;

const semente = '35000000-0000-4000-8000-00000000000a';
const videira = '35000000-0000-4000-8000-00000000000b';
const louvor = '35000000-0000-4000-8000-0000000000a1';
const kids = '35000000-0000-4000-8000-0000000000a2';
const arquivado = '35000000-0000-4000-8000-0000000000a3';
const recepcao = '35000000-0000-4000-8000-0000000000b1';

const CHURCH_OF: Record<string, string> = {
  [louvor]: semente,
  [kids]: semente,
  [arquivado]: semente,
  [recepcao]: videira,
};

let admin: pg.Client;
let scratch: pg.Client;
let folder: string;

interface JournalEntry {
  tag: string;
}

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

interface SeedServesInput {
  user: string;
  ministry: string;
  level?: 'leader' | 'volunteer';
  status?: 'active' | 'inactive';
}

/** A membership of the person's current profile in that Ministry's Church, made when they have none. */
async function serves({
  user,
  ministry,
  level = 'leader',
  status = 'active',
}: SeedServesInput): Promise<string> {
  const church = CHURCH_OF[ministry];
  await scratch.query(
    `INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2) ON CONFLICT DO NOTHING`,
    [user, `${user}@copy.test`],
  );
  await scratch.query(
    `INSERT INTO volunteer (church_id, user_id) SELECT $1, $2
     WHERE NOT EXISTS (SELECT 1 FROM volunteer WHERE church_id = $1 AND user_id = $2 AND left_at IS NULL)`,
    [church, user],
  );
  const { rows } = await scratch.query(
    `INSERT INTO ministry_membership (church_id, volunteer_id, ministry_id, ministry_access_level, status)
     SELECT $1, id, $3, $4, $5 FROM volunteer WHERE church_id = $1 AND user_id = $2 AND left_at IS NULL
     RETURNING id`,
    [church, user, ministry, level, status],
  );
  return rows[0].id;
}

/** Retires the person's profile and leaves its memberships active, as the old race did. */
async function leave(user: string) {
  await scratch.query(
    'UPDATE volunteer SET left_at = now() WHERE user_id = $1',
    [user],
  );
}

/** Drops the one grant on its way in, as a broken copy would. */
async function loseTheGrantOf(user: string) {
  await scratch.query(`
    CREATE FUNCTION lose_grant() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RETURN CASE WHEN NEW.user_id = '${user}' THEN NULL ELSE NEW END; END $$;
    CREATE TRIGGER lose_grant BEFORE INSERT ON access_grant FOR EACH ROW EXECUTE FUNCTION lose_grant()`);
}

async function leaders() {
  const { rows } = await scratch.query(
    `SELECT m.name AS ministry, g.user_id AS "userId", g.church_id AS "churchId"
     FROM access_grant g JOIN ministry m ON m.id = g.ministry_id
     WHERE g.role = 'ministry-leader' ORDER BY m.id, g.user_id`,
  );
  return rows;
}

const leads = (ministry: string, userId: string, churchId = semente) => ({
  ministry,
  userId,
  churchId,
});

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

  // A migrations copy whose journal stops before the copy.
  folder = mkdtempSync(join(tmpdir(), 'ministry-leader-copy-'));
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(({ tag }: JournalEntry) =>
    COPY.test(tag),
  );
  if (index < 0) throw new Error('Missing migration: the copy');
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
  await migrate(drizzle(scratch), { migrationsFolder: folder });

  for (const [id, name] of [
    [semente, 'Igreja Semente'],
    [videira, 'Igreja Videira'],
  ]) {
    await scratch.query(
      'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
      [id, name, id],
    );
    await scratch.query('INSERT INTO church (id) VALUES ($1)', [id]);
  }
  for (const [id, name] of [
    [louvor, 'Louvor'],
    [kids, 'Kids'],
    [arquivado, 'Arquivado'],
    [recepcao, 'Recepção'],
  ] as const) {
    await scratch.query(
      'INSERT INTO ministry (id, church_id, name, deleted_at) VALUES ($1, $2, $3, $4)',
      [id, CHURCH_OF[id], name, id === arquivado ? new Date() : null],
    );
  }
});

// Each case plants its rows and copies them in one transaction, then undoes it.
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

describe('the copy of Ministry leaders', () => {
  it('gives each leader one grant for each Ministry they lead, archived ones included', async () => {
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'ana', ministry: arquivado });
    await serves({ user: 'bia', ministry: louvor });
    await serves({ user: 'bia', ministry: kids, level: 'volunteer' });
    await serves({ user: 'caio', ministry: recepcao });

    await runMigration(COPY);

    expect(await leaders()).toEqual([
      leads('Louvor', 'ana'),
      leads('Louvor', 'bia'),
      leads('Arquivado', 'ana'),
      leads('Recepção', 'caio', videira),
    ]);
  });

  it('gives nothing for an ended membership or a profile that left, and goes on', async () => {
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'bia', ministry: louvor, status: 'inactive' });
    await serves({ user: 'caio', ministry: louvor });
    await leave('caio');

    await runMigration(COPY);

    expect(await leaders()).toEqual([leads('Louvor', 'ana')]);
  });

  it('stops when a leader got no grant, and names the Ministry', async () => {
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'bia', ministry: louvor });
    await serves({ user: 'ana', ministry: kids });
    await loseTheGrantOf('bia');

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: leader counts differ: Louvor (${louvor}) of Igreja Semente (${semente}) had 2 leaders and now has 1`,
    );
  });

  it('stops when a leader of an archived Ministry got no grant', async () => {
    await serves({ user: 'ana', ministry: arquivado });
    await loseTheGrantOf('ana');

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: leader counts differ: Arquivado (${arquivado}) of Igreja Semente (${semente}) had 1 leaders and now has 0`,
    );
  });

  it('gives one grant to a person with two active leader memberships in one Ministry', async () => {
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'ana', ministry: louvor });

    await runMigration(COPY);

    expect(await leaders()).toEqual([leads('Louvor', 'ana')]);
  });

  it('still stops on a missing grant in a Ministry with a person stored twice', async () => {
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'ana', ministry: louvor });
    await serves({ user: 'bia', ministry: louvor });
    await loseTheGrantOf('bia');

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: leader counts differ: Louvor (${louvor}) of Igreja Semente (${semente}) had 2 leaders and now has 1`,
    );
  });
});

// Last in the file: it commits the migration. The statements of the previous
// application, sent while the migration holds its locks. What each ends as is
// pinned here.
describe('requests of the previous application that had to wait', () => {
  const clients: pg.Client[] = [];
  const settled: Record<string, PromiseSettledResult<pg.QueryResult>> = {};

  async function connect() {
    const url = new URL(getIntegrationDatabaseUrl());
    url.pathname = `/${scratchName}`;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    clients.push(client);
    return client;
  }

  beforeAll(async () => {
    await serves({ user: 'ana', ministry: louvor });
    const bia = await serves({ user: 'bia', ministry: louvor });
    const caio = await serves({
      user: 'caio',
      ministry: louvor,
      level: 'volunteer',
    });
    const dora = await serves({
      user: 'dora',
      ministry: louvor,
      level: 'volunteer',
    });
    const watcher = await connect();
    const waiters = async () => {
      const { rows } = await watcher.query(
        `SELECT count(*)::int AS "n" FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      return rows[0].n;
    };
    const untilWaiting = (count: number) =>
      vi.waitFor(async () => expect(await waiters()).toBe(count), {
        timeout: 10_000,
      });

    // Its order: the profile, then the membership.
    const underWay = await connect();
    await underWay.query('BEGIN');
    await underWay.query(
      `SELECT id FROM volunteer WHERE user_id = 'caio' FOR NO KEY UPDATE`,
    );

    await scratch.query('BEGIN');
    const copying = runMigration(COPY);
    await untilWaiting(1);
    await underWay.query(
      `UPDATE ministry_membership SET ministry_access_level = 'leader' WHERE id = $1`,
      [caio],
    );
    await underWay.query('COMMIT');
    await copying;
    await runMigration(DROP);

    const requests = {
      raise: `UPDATE ministry_membership SET ministry_access_level = 'leader' WHERE id = '${dora}'`,
      lower: `UPDATE ministry_membership SET ministry_access_level = 'volunteer' WHERE id = '${bia}'`,
      add: `INSERT INTO ministry_membership (church_id, volunteer_id, ministry_id, ministry_access_level)
        SELECT church_id, id, '${kids}', 'leader' FROM volunteer WHERE user_id = 'dora'`,
      authority: `SELECT ministry_access_level FROM ministry_membership WHERE id = '${bia}'`,
    };
    const pending = Object.entries(requests).map(async ([name, sql]) => {
      const client = await connect();
      const [result] = await Promise.allSettled([client.query(sql)]);
      settled[name] = result;
    });
    await untilWaiting(Object.keys(requests).length);
    expect(settled).toEqual({});
    await scratch.query('COMMIT');
    await Promise.all(pending);
  });

  afterAll(async () => {
    for (const client of clients) await client.end();
  });

  it('copies a change that was already under way when the migration came', async () => {
    expect(await leaders()).toEqual([
      leads('Louvor', 'ana'),
      leads('Louvor', 'bia'),
      leads('Louvor', 'caio'),
    ]);
  });

  it.each([
    'raise',
    'lower',
    'add',
    'authority',
  ])('fails a request to %s that uses the old column, so nothing is lost unseen', (name) => {
    expect(settled[name]).toMatchObject({
      status: 'rejected',
      reason: { code: '42703' },
    });
  });

  it('keeps the offered level of a Ministry Invitation', async () => {
    const { rows } = await scratch.query(
      `SELECT table_name AS "table" FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'ministry_access_level'`,
    );
    expect(rows).toEqual([{ table: 'ministry_invitation' }]);
  });
});
