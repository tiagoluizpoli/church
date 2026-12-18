import { asc, eq } from 'drizzle-orm';
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDatabase, testDb } from './schema/setup';
import {
  grantChurchAdmin,
  grantChurchRole,
  grantMinistryLeader,
  revokeChurchAdmin,
  revokeChurchRole,
  revokeMinistryLeader,
  transferChurchOwner,
} from '@/access-grants';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';
import * as schema from '@/schema';
import { createChurch } from '@/tenancy';

const CHURCH = 'd1000000-0000-4000-8000-000000000001';
const OTHER_CHURCH = 'd1000000-0000-4000-8000-000000000002';

const grantsOf = (churchId: string) =>
  testDb
    .select({
      userId: schema.accessGrant.userId,
      role: schema.accessGrant.role,
      ministryId: schema.accessGrant.ministryId,
    })
    .from(schema.accessGrant)
    .where(eq(schema.accessGrant.churchId, churchId))
    .orderBy(asc(schema.accessGrant.userId), asc(schema.accessGrant.role));

const held = (userId: string, role: string) => ({
  userId,
  role,
  ministryId: null,
});

describe('granting Admin', () => {
  beforeEach(async () => {
    await clearDatabase();
    for (const [id, slug] of [
      [CHURCH, 'grant-church'],
      [OTHER_CHURCH, 'other-grant-church'],
    ] as const) {
      await createChurch({ db: testDb, id, name: slug, slug });
    }
    await testDb.insert(schema.user).values(
      ['ana', 'bia'].map((id) => ({
        id,
        name: id,
        email: `${id}@grants.test`,
      })),
    );
  });

  it('makes the first admin of a Church its Owner, and the next one Admin', async () => {
    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'ana' });
    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'bia' });

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'owner'),
      held('bia', 'admin'),
    ]);
  });

  it('looks at no other Church', async () => {
    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'ana' });
    await grantChurchAdmin({
      db: testDb,
      churchId: OTHER_CHURCH,
      userId: 'bia',
    });

    expect(await grantsOf(OTHER_CHURCH)).toEqual([held('bia', 'owner')]);
  });

  it('gives no second Owner when the Owner is missing but an Admin exists', async () => {
    await testDb
      .insert(schema.accessGrant)
      .values({ churchId: CHURCH, userId: 'ana', role: 'admin' });

    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'bia' });

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'admin'),
      held('bia', 'admin'),
    ]);
  });

  it('makes the next one Owner when the Church has only a Finance grant', async () => {
    await testDb
      .insert(schema.accessGrant)
      .values({ churchId: CHURCH, userId: 'ana', role: 'finance' });

    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'bia' });

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'finance'),
      held('bia', 'owner'),
    ]);
  });

  it('adds nothing for somebody who already is Owner or Admin', async () => {
    for (const userId of ['ana', 'bia', 'ana', 'bia']) {
      await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId });
    }

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'owner'),
      held('bia', 'admin'),
    ]);
  });

  /** Both start before either commits: the second waits for the first. */
  async function grantAtOnce([first, second]: [string, string]) {
    // The test pool is full with the two transactions: this one only watches.
    const watcher = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await watcher.connect();
    let commitFirst = () => {};
    const told = new Promise<void>((resolve) => {
      commitFirst = resolve;
    });
    let firstGranted = () => {};
    const granted = new Promise<void>((resolve) => {
      firstGranted = resolve;
    });
    const grantingFirst = testDb.transaction(async (tx) => {
      await grantChurchAdmin({ db: tx, churchId: CHURCH, userId: first });
      firstGranted();
      await told;
    });
    await granted;
    const grantingSecond = testDb.transaction((tx) =>
      grantChurchAdmin({ db: tx, churchId: CHURCH, userId: second }),
    );
    await expect
      .poll(async () => {
        const { rowCount } = await watcher.query(
          `select 1 from pg_stat_activity where datname = current_database()
             and wait_event_type = 'Lock' and query ilike '%access_grant%'`,
        );
        return rowCount;
      })
      .toBe(1);
    commitFirst();
    await Promise.all([grantingFirst, grantingSecond]);
    await watcher.end();
  }

  it('gives one Owner and one Admin when two are granted at once', async () => {
    await grantAtOnce(['ana', 'bia']);

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'owner'),
      held('bia', 'admin'),
    ]);
  });

  it('gives one Owner grant and nothing else when one person is granted twice at once', async () => {
    await grantAtOnce(['ana', 'ana']);

    expect(await grantsOf(CHURCH)).toEqual([held('ana', 'owner')]);
  });
});

describe('moving the Owner role', () => {
  beforeEach(async () => {
    await clearDatabase();
    for (const [id, slug] of [
      [CHURCH, 'grant-church'],
      [OTHER_CHURCH, 'other-grant-church'],
    ] as const) {
      await createChurch({ db: testDb, id, name: slug, slug });
    }
    await testDb.insert(schema.user).values(
      ['ana', 'bia'].map((id) => ({
        id,
        name: id,
        email: `${id}@grants.test`,
      })),
    );
  });

  const transfer = () =>
    testDb.transaction((tx) =>
      transferChurchOwner({
        db: tx,
        churchId: CHURCH,
        fromUserId: 'ana',
        toUserId: 'bia',
      }),
    );

  it('makes the receiver Owner without Admin, the previous Owner Admin, and keeps the rest', async () => {
    await testDb.insert(schema.accessGrant).values([
      { churchId: CHURCH, userId: 'ana', role: 'owner' },
      { churchId: CHURCH, userId: 'ana', role: 'finance' },
      { churchId: CHURCH, userId: 'bia', role: 'admin' },
      { churchId: CHURCH, userId: 'bia', role: 'finance' },
      { churchId: OTHER_CHURCH, userId: 'ana', role: 'owner' },
      { churchId: OTHER_CHURCH, userId: 'bia', role: 'admin' },
    ]);

    await transfer();

    expect(await grantsOf(CHURCH)).toEqual([
      held('ana', 'admin'),
      held('ana', 'finance'),
      held('bia', 'finance'),
      held('bia', 'owner'),
    ]);
    expect(await grantsOf(OTHER_CHURCH)).toEqual([
      held('ana', 'owner'),
      held('bia', 'admin'),
    ]);
  });

  it('refuses, changing nothing, when the giver is not the Owner', async () => {
    const before = [held('ana', 'admin'), held('bia', 'admin')];
    await testDb
      .insert(schema.accessGrant)
      .values(before.map((grant) => ({ ...grant, churchId: CHURCH })));

    await expect(transfer()).rejects.toThrow('is not its Owner');

    expect(await grantsOf(CHURCH)).toEqual(before);
  });
});

describe('a Church-wide role', () => {
  it.each(['owner', 'admin'])('is never %s', async (role) => {
    await clearDatabase();
    await createChurch({
      db: testDb,
      id: CHURCH,
      name: 'Grant Church',
      slug: 'grant-church',
    });
    await testDb
      .insert(schema.user)
      .values({ id: 'ana', name: 'ana', email: 'ana@grants.test' });
    await testDb
      .insert(schema.accessGrant)
      .values({ churchId: CHURCH, userId: 'ana', role });
    const input = { db: testDb, churchId: CHURCH, userId: 'ana', role };

    await expect(grantChurchRole(input)).rejects.toThrow('not given');
    await expect(revokeChurchRole(input)).rejects.toThrow('not given');

    expect(await grantsOf(CHURCH)).toEqual([held('ana', role)]);
  });
});

describe('taking Admin away', () => {
  it("removes the person's Admin grant of that Church and nothing else", async () => {
    await clearDatabase();
    for (const [id, slug] of [
      [CHURCH, 'grant-church'],
      [OTHER_CHURCH, 'other-grant-church'],
    ] as const) {
      await createChurch({ db: testDb, id, name: slug, slug });
    }
    await testDb
      .insert(schema.user)
      .values({ id: 'ana', name: 'ana', email: 'ana@grants.test' });
    await testDb.insert(schema.accessGrant).values([
      { churchId: CHURCH, userId: 'ana', role: 'admin' },
      { churchId: CHURCH, userId: 'ana', role: 'finance' },
      { churchId: OTHER_CHURCH, userId: 'ana', role: 'admin' },
    ]);

    await revokeChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'ana' });

    expect(await grantsOf(CHURCH)).toEqual([held('ana', 'finance')]);
    expect(await grantsOf(OTHER_CHURCH)).toEqual([held('ana', 'admin')]);
  });

  it('never takes the Owner role', async () => {
    await clearDatabase();
    await createChurch({
      db: testDb,
      id: CHURCH,
      name: 'Grant Church',
      slug: 'grant-church',
    });
    await testDb
      .insert(schema.user)
      .values({ id: 'ana', name: 'ana', email: 'ana@grants.test' });
    await grantChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'ana' });

    await revokeChurchAdmin({ db: testDb, churchId: CHURCH, userId: 'ana' });

    expect(await grantsOf(CHURCH)).toEqual([held('ana', 'owner')]);
  });
});

describe('a Ministry leader', () => {
  const KIDS = 'd1000000-0000-4000-8000-0000000000a1';
  const MUSIC = 'd1000000-0000-4000-8000-0000000000a2';
  const leads = (userId: string, ministryId: string) => ({
    userId,
    role: 'ministry-leader',
    ministryId,
  });

  beforeEach(async () => {
    await clearDatabase();
    await createChurch({
      db: testDb,
      id: CHURCH,
      name: 'Grant Church',
      slug: 'grant-church',
    });
    await testDb.insert(schema.ministry).values([
      { id: KIDS, churchId: CHURCH, name: 'Kids' },
      { id: MUSIC, churchId: CHURCH, name: 'Music' },
    ]);
    await testDb.insert(schema.user).values(
      ['ana', 'bia'].map((id) => ({
        id,
        name: id,
        email: `${id}@grants.test`,
      })),
    );
  });

  it('holds one grant for the Ministry, however often it is given', async () => {
    const kids = { db: testDb, churchId: CHURCH, ministryId: KIDS };
    await grantMinistryLeader({ ...kids, userId: 'ana' });
    await grantMinistryLeader({ ...kids, userId: 'ana' });

    expect(await grantsOf(CHURCH)).toEqual([leads('ana', KIDS)]);
  });

  it('loses the named Ministry alone, and nobody else loses anything', async () => {
    const church = { db: testDb, churchId: CHURCH };
    await grantChurchAdmin({ ...church, userId: 'ana' });
    await grantMinistryLeader({ ...church, ministryId: KIDS, userId: 'ana' });
    await grantMinistryLeader({ ...church, ministryId: MUSIC, userId: 'ana' });
    await grantMinistryLeader({ ...church, ministryId: KIDS, userId: 'bia' });

    await revokeMinistryLeader({
      ...church,
      ministryIds: [KIDS],
      userId: 'ana',
    });

    expect(await grantsOf(CHURCH)).toEqual([
      leads('ana', MUSIC),
      held('ana', 'owner'),
      leads('bia', KIDS),
    ]);
  });

  it('keeps every Ministry when none is named', async () => {
    const church = { db: testDb, churchId: CHURCH, userId: 'ana' };
    await grantMinistryLeader({ ...church, ministryId: KIDS });

    await revokeMinistryLeader({ ...church, ministryIds: [] });

    expect(await grantsOf(CHURCH)).toEqual([leads('ana', KIDS)]);
  });
});
