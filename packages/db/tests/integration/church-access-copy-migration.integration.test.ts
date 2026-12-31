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
const scratchName = `church_access_copy_${process.pid}`;

// Found by name, so generating the files again under new numbers needs no edit.
const COPY = /^\d{4}_church_access_copy$/;
const CHECKS = /^\d{4}_church_access_checks$/;

const semente = '34000000-0000-4000-8000-00000000000a';
const videira = '34000000-0000-4000-8000-00000000000b';
const vazia = '34000000-0000-4000-8000-00000000000c';

const FIRST = '2026-01-01T12:00:00Z';
const LATER = '2026-02-01T12:00:00Z';
const LAST = '2026-03-01T12:00:00Z';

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

interface SeedMemberInput {
  id: string;
  church: string;
  role?: string;
  at?: string;
  user?: string;
}

async function seedMember({
  id,
  church,
  role = 'admin',
  at = FIRST,
  user = `user-${id}`,
}: SeedMemberInput) {
  await scratch.query(
    `INSERT INTO "user" (id, name, email) VALUES ($1, $1, $2) ON CONFLICT DO NOTHING`,
    [user, `${user}@copy.test`],
  );
  await scratch.query(
    'INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES ($1, $2, $3, $4, $5)',
    [id, church, user, role, at],
  );
}

interface SeedOfferInput {
  id: string;
  church: string;
  role: string | null;
  status?: string;
}

async function seedOffer({
  id,
  church,
  role,
  status = 'pending',
}: SeedOfferInput) {
  await scratch.query(
    `INSERT INTO "user" (id, name, email) VALUES ('inviter', 'inviter', 'inviter@copy.test')
     ON CONFLICT DO NOTHING`,
  );
  await scratch.query(
    `INSERT INTO invitation (id, organization_id, email, role, status, expires_at, inviter_id)
     VALUES ($1, $2, $3, $4, $5, now(), 'inviter')`,
    [id, church, `${id}@copy.test`, role, status],
  );
}

/** Drops the one grant on its way in, as a broken copy would. */
async function loseTheGrantOf(user: string) {
  await scratch.query(`
    CREATE FUNCTION lose_grant() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RETURN CASE WHEN NEW.user_id = '${user}' THEN NULL ELSE NEW END; END $$;
    CREATE TRIGGER lose_grant BEFORE INSERT ON access_grant FOR EACH ROW EXECUTE FUNCTION lose_grant()`);
}

async function grants(church: string) {
  const { rows } = await scratch.query(
    `SELECT user_id AS "userId", role, ministry_id AS "ministryId"
     FROM access_grant WHERE church_id = $1 ORDER BY user_id, role`,
    [church],
  );
  return rows;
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

  // A migrations copy whose journal stops before the copy.
  folder = mkdtempSync(join(tmpdir(), 'church-access-copy-'));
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
    [vazia, 'Igreja Vazia'],
  ]) {
    await scratch.query(
      'INSERT INTO organization (id, name, slug, created_at) VALUES ($1, $2, $3, now())',
      [id, name, id],
    );
    await scratch.query('INSERT INTO church (id) VALUES ($1)', [id]);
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

describe('the copy of admins', () => {
  it('makes the earliest admin of each Church its Owner and the others Admins', async () => {
    await seedMember({ id: 'ana', church: semente, at: LATER });
    await seedMember({ id: 'bia', church: semente, at: FIRST });
    await seedMember({ id: 'caio', church: semente, at: LATER });
    await seedMember({ id: 'dora', church: semente, role: 'member' });
    await seedMember({ id: 'edu', church: videira, at: LATER });
    await seedMember({ id: 'fabio', church: vazia, role: 'member' });

    await runMigration(COPY);

    expect(await grants(semente)).toEqual([
      { userId: 'user-ana', role: 'admin', ministryId: null },
      { userId: 'user-bia', role: 'owner', ministryId: null },
      { userId: 'user-caio', role: 'admin', ministryId: null },
    ]);
    expect(await grants(videira)).toEqual([
      { userId: 'user-edu', role: 'owner', ministryId: null },
    ]);
    expect(await grants(vazia)).toEqual([]);
    const { rows } = await scratch.query('SELECT DISTINCT role FROM member');
    expect(rows).toEqual([{ role: 'member' }]);
  });

  it('breaks a tie on the join time by the id of the membership', async () => {
    await seedMember({ id: 'membership-2', church: semente, user: 'ana' });
    await seedMember({ id: 'membership-1', church: semente, user: 'zeca' });

    await runMigration(COPY);

    expect(await grants(semente)).toEqual([
      { userId: 'ana', role: 'admin', ministryId: null },
      { userId: 'zeca', role: 'owner', ministryId: null },
    ]);
  });

  it('stops when an admin got no grant, and names the Church', async () => {
    await seedMember({ id: 'ana', church: semente });
    await seedMember({ id: 'bia', church: semente, at: LATER });
    await loseTheGrantOf('user-bia');

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: admin counts differ: Igreja Semente (${semente}) had 2 admins and now has 1, 1 of them Owner`,
    );
  });

  it('gives one grant to a person stored twice, dated by their earliest row', async () => {
    await seedMember({ id: 'edu-1', church: videira, user: 'edu', at: FIRST });
    await seedMember({ id: 'gil', church: videira, user: 'gil', at: LATER });
    await seedMember({ id: 'edu-2', church: videira, user: 'edu', at: LAST });

    await runMigration(COPY);

    expect(await grants(videira)).toEqual([
      { userId: 'edu', role: 'owner', ministryId: null },
      { userId: 'gil', role: 'admin', ministryId: null },
    ]);
  });

  // A plain member who accepted an admin offer holds an old plain row and a
  // newer admin one: they joined the Church with the first.
  it('dates a person by a plain row too, when that is when they joined', async () => {
    await seedMember({
      id: 'edu-1',
      church: videira,
      user: 'edu',
      role: 'member',
      at: FIRST,
    });
    await seedMember({ id: 'gil', church: videira, user: 'gil', at: LATER });
    await seedMember({ id: 'edu-2', church: videira, user: 'edu', at: LAST });

    await runMigration(COPY);

    expect(await grants(videira)).toEqual([
      { userId: 'edu', role: 'owner', ministryId: null },
      { userId: 'gil', role: 'admin', ministryId: null },
    ]);
  });

  it('still stops on a missing grant in a Church with a person stored twice', async () => {
    await seedMember({ id: 'ana-1', church: semente, user: 'ana' });
    await seedMember({ id: 'ana-2', church: semente, user: 'ana', at: LATER });
    await seedMember({ id: 'bia', church: semente, at: LATER });
    await loseTheGrantOf('user-bia');

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: admin counts differ: Igreja Semente (${semente}) had 2 admins and now has 1, 1 of them Owner`,
    );
  });

  it.each([
    'an admin',
    'an admin offer',
  ])('stops on %s of an organization without a church row, and names it', async (held) => {
    await scratch.query('DELETE FROM church WHERE id = $1', [vazia]);
    if (held === 'an admin') await seedMember({ id: 'ana', church: vazia });
    else await seedOffer({ id: 'offer', church: vazia, role: 'admin' });

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: an admin or an admin offer without a church row: Igreja Vazia (${vazia})`,
    );
  });

  it('stops on an unknown value in member.role, and names the Church', async () => {
    await seedMember({ id: 'ana', church: semente });
    await seedMember({ id: 'bia', church: videira, role: 'owner' });

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: unknown role: Igreja Videira (${videira}) holds 'owner' in member.role`,
    );
  });
});

describe('the copy of offers', () => {
  it('moves the offered admin to its own column, whatever its status', async () => {
    await seedOffer({ id: 'pending-admin', church: semente, role: 'admin' });
    await seedOffer({
      id: 'revoked-admin',
      church: semente,
      role: 'admin',
      status: 'canceled',
    });
    await seedOffer({ id: 'plain', church: semente, role: 'member' });
    await seedOffer({ id: 'without-role', church: semente, role: null });

    await runMigration(COPY);

    const { rows } = await scratch.query(
      'SELECT id, role, offered_access_role AS offered FROM invitation ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 'pending-admin', role: 'member', offered: 'admin' },
      { id: 'plain', role: 'member', offered: null },
      { id: 'revoked-admin', role: 'member', offered: 'admin' },
      { id: 'without-role', role: 'member', offered: null },
    ]);
  });

  it('stops on an unknown value in invitation.role, and names the Church', async () => {
    await seedOffer({ id: 'odd', church: semente, role: 'admin,member' });

    await expect(runMigration(COPY)).rejects.toThrow(
      `access_grant copy: unknown role: Igreja Semente (${semente}) holds 'admin,member' in invitation.role`,
    );
  });
});

describe('the database afterwards', () => {
  it.each([
    ['member.role', `UPDATE member SET role = 'admin'`],
    ['invitation.role', `UPDATE invitation SET role = 'admin'`],
  ])('refuses "admin" in %s', async (_, sql) => {
    await seedMember({ id: 'ana', church: semente });
    await seedOffer({ id: 'offer', church: semente, role: 'admin' });
    await runMigration(COPY);
    await runMigration(CHECKS);

    await expect(scratch.query(sql)).rejects.toThrow(/plain_role_check/);
  });

  it('refuses a second Owner of one Church, and allows one of another', async () => {
    await seedMember({ id: 'ana', church: semente });
    await seedMember({ id: 'bia', church: semente, role: 'member' });
    await runMigration(COPY);
    const makeOwner = (church: string) =>
      scratch.query(
        `INSERT INTO access_grant (user_id, church_id, role) VALUES ('user-bia', $1, 'owner')`,
        [church],
      );

    await makeOwner(videira);
    await expect(makeOwner(semente)).rejects.toThrow(
      /access_grant_one_owner_idx/,
    );
  });

  it('refuses the same Church-wide role twice for one person', async () => {
    await seedMember({ id: 'ana', church: semente });
    await runMigration(COPY);
    const makeAdmin = () =>
      scratch.query(
        `INSERT INTO access_grant (user_id, church_id, role) VALUES ('user-ana', $1, 'admin')`,
        [semente],
      );

    await makeAdmin();
    await expect(makeAdmin()).rejects.toThrow(/access_grant_holder_unique/);
  });
});

// Last in the file: it commits the migration. The statements of the previous
// application, sent while the migration holds its locks. The lock makes them
// wait; it doesn't make them right, and what each ends as is pinned here.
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
    await seedMember({ id: 'olga', church: semente });
    await seedMember({ id: 'bia', church: semente, at: LATER });
    await seedMember({
      id: 'caio',
      church: semente,
      role: 'member',
      at: LATER,
    });
    await seedMember({ id: 'dora', church: semente, role: 'member' });
    await seedOffer({ id: 'offer', church: semente, role: 'admin' });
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

    const underWay = await connect();
    await underWay.query('BEGIN');
    await underWay.query(`UPDATE member SET role = 'admin' WHERE id = 'caio'`);

    await scratch.query('BEGIN');
    const copying = runMigration(COPY);
    await untilWaiting(1);
    await underWay.query('COMMIT');
    await copying;
    await runMigration(CHECKS);

    const requests = {
      raise: `UPDATE member SET role = 'admin' WHERE id = 'dora'`,
      lower: `UPDATE member SET role = 'member' WHERE id = 'bia'`,
      authority: `SELECT role FROM member WHERE id = 'olga'`,
      accept: `UPDATE invitation SET status = 'accepted' WHERE id = 'offer' RETURNING role`,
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

  const rowsOf = (name: string) => {
    const result = settled[name];
    return result?.status === 'fulfilled' ? result.value.rows : result;
  };

  it('copies a change that was already under way when the migration came', async () => {
    expect(await grants(semente)).toContainEqual({
      userId: 'user-caio',
      role: 'admin',
      ministryId: null,
    });
  });

  it('refuses to make somebody an admin in the old column', async () => {
    expect(settled.raise).toMatchObject({
      status: 'rejected',
      reason: { code: '23514', constraint: 'member_plain_role_check' },
    });
    expect(await grants(semente)).not.toContainEqual(
      expect.objectContaining({ userId: 'user-dora' }),
    );
  });

  // Known and accepted: the previous server is stopped for data that matters.
  it('lets a write that lowers an Admin succeed, and they stay an Admin', async () => {
    expect(settled.lower).toMatchObject({
      status: 'fulfilled',
      value: { rowCount: 1 },
    });
    expect(await grants(semente)).toContainEqual({
      userId: 'user-bia',
      role: 'admin',
      ministryId: null,
    });
  });

  it('tells a request that only now reads who is an admin that nobody is', () => {
    expect(rowsOf('authority')).toEqual([{ role: 'member' }]);
  });

  // Known and accepted, for the same reason: the offer is used up.
  it('gives an accepted admin offer as a plain membership', () => {
    expect(rowsOf('accept')).toEqual([{ role: 'member' }]);
  });
});
