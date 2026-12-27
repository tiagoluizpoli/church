import { appConfig } from '@church/app-config';
import {
  accessGrant,
  church,
  grantChurchAdmin,
  identityAudit,
  invitation,
  member,
  ownershipTransfer,
  runtimeConfiguration,
  timedJob,
  transferChurchOwner,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { m } from '@church/i18n/messages';
import {
  addMilliseconds,
  type Instant,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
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
import { CompleteOwnershipTransfersJob } from '@/modules/core/application/complete-ownership-transfers-job';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { ChurchInvitationId } from '@/modules/core/domain/branded-ids/church-invitation-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleOwnershipTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-ownership-transfer.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const CHURCH = '93333333-3333-4333-8333-333333333333';
const OTHER_CHURCH = '94444444-4444-4444-8444-444444444444';
const NOW = parseInstant({ value: '2026-11-03T12:00:00.000Z' });
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const after = (ms: number): Instant =>
  addMilliseconds({ instant: NOW, milliseconds: ms });

let server: UserHeaderApp;

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

interface PersonInput {
  key: string;
  church?: string;
  roles?: string[];
}

const memberId = (key: string) => `m-${key}`;

async function person({ key, church = CHURCH, roles = [] }: PersonInput) {
  await buildUser({ db, id: key, name: key, email: `${key}@transfer.test` });
  await buildChurchMembership({
    db,
    id: memberId(key),
    churchId: church,
    userId: key,
    accessLevel: 'member',
  });
  // Granted directly: built as an admin, a Church's first one is its Owner.
  for (const role of roles) {
    await db
      .insert(accessGrant)
      .values({ churchId: church, userId: key, role });
  }
}

beforeEach(async () => {
  setTestClock({ instant: NOW });
  server.logLines.length = 0;
  await truncateAll();
  for (const [id, slug] of [
    [CHURCH, 'transfer-a'],
    [OTHER_CHURCH, 'transfer-b'],
  ] as const) {
    await buildChurch({ db, id, name: slug, slug, timezone: 'UTC' });
  }
  await person({ key: 'olga', roles: ['owner', 'finance'] });
  await person({ key: 'ada', roles: ['admin', 'finance'] });
  await person({ key: 'pat' });
  await person({ key: 'bea', church: OTHER_CHURCH, roles: ['owner'] });
});

afterEach(() => {
  resetClock();
});

interface StartInput {
  as?: string;
  target: string;
  church?: string;
}

const start = ({ as = 'olga', target, church = CHURCH }: StartInput) =>
  server.call({
    as,
    church,
    method: 'POST',
    path: `/people/${memberId(target)}/ownership-transfer`,
  });

interface CancelInput extends StartInput {
  id: string;
}

const cancel = ({ as = 'olga', target, church = CHURCH, id }: CancelInput) =>
  server.call({
    as,
    church,
    method: 'DELETE',
    path: `/people/${memberId(target)}/ownership-transfer/${id}`,
  });

const transfers = () =>
  db.select().from(ownershipTransfer).orderBy(asc(ownershipTransfer.id));

const audits = () =>
  db.select().from(identityAudit).orderBy(asc(identityAudit.timestamp));

/** Who holds each Church-wide grant of a Church, as stored: `ada admin`. */
async function grantsOf(church = CHURCH) {
  const grants = await db
    .select()
    .from(accessGrant)
    .where(
      and(eq(accessGrant.churchId, church), isNull(accessGrant.ministryId)),
    );
  return grants.map(({ userId, role }) => `${userId} ${role}`).toSorted();
}

const UNCHANGED = ['ada admin', 'ada finance', 'olga finance', 'olga owner'];

describe('starting an Ownership Transfer', () => {
  it('answers when it takes effect, 24 hours on, audits it, and moves nothing yet', async () => {
    const res = await start({ target: 'pat' });

    const [stored] = await transfers();
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      id: stored?.id,
      memberId: memberId('pat'),
      effectiveAt: '2026-11-04T12:00:00.000Z',
    });
    expect(stored).toEqual({
      id: expect.any(String),
      churchId: CHURCH,
      requestedById: 'olga',
      receiverId: 'pat',
      requestedAt: toDate({ instant: NOW }),
      effectiveAt: new Date('2026-11-04T12:00:00.000Z'),
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
    });
    expect(await audits()).toEqual([
      expect.objectContaining({
        churchId: CHURCH,
        actorId: 'olga',
        subjectId: 'pat',
        action: 'ownership_transfer_started',
        details: {
          ownershipTransferId: stored?.id,
          effectiveAt: '2026-11-04T12:00:00.000Z',
        },
        timestamp: toDate({ instant: NOW }),
      }),
    ]);
    expect(await grantsOf()).toEqual(UNCHANGED);
  });

  it('refuses the Owner choosing themselves', async () => {
    const res = await start({ target: 'olga' });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      error: 'OWNERSHIP_RECEIVER_INVALID',
      message: m.error_ownership_receiver_invalid({}, { locale: 'pt-BR' }),
    });
    expect(await transfers()).toEqual([]);
  });

  it('refuses a second one while one is pending', async () => {
    await start({ target: 'pat' });

    const res = await start({ target: 'ada' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'OWNERSHIP_TRANSFER_PENDING',
      message: m.error_ownership_transfer_pending({}, { locale: 'pt-BR' }),
    });
    expect(await transfers()).toHaveLength(1);
    expect(await audits()).toHaveLength(1);
  });

  it('is the Owner’s alone: an Admin, a member and another Church’s Owner are refused', async () => {
    for (const as of ['ada', 'pat']) {
      const res = await start({ as, target: 'pat' });
      expect([as, res.statusCode, res.json().error]).toEqual([
        as,
        403,
        'FORBIDDEN',
      ]);
    }
    const elsewhere = await start({
      as: 'bea',
      church: OTHER_CHURCH,
      target: 'pat',
    });
    expect(elsewhere.statusCode).toBe(404);
    expect(await transfers()).toEqual([]);
  });
});

/** Makes an Admin the Owner, as only the Platform Operator could, by hand. */
const reassignByHand = (userId: string) =>
  db.transaction((tx) =>
    transferChurchOwner({
      db: tx,
      churchId: CHURCH,
      fromUserId: 'olga',
      toUserId: userId,
    }),
  );

describe('cancelling an Ownership Transfer', () => {
  async function pending(target = 'pat') {
    const res = await start({ target });
    return res.json().id as string;
  }

  it('cancels while it is pending, even past its time, and audits who', async () => {
    const id = await pending();
    const at = after(25 * HOUR_MS);
    setTestClock({ instant: at });

    const res = await cancel({ target: 'pat', id });

    expect(res.statusCode).toBe(204);
    expect(await transfers()).toEqual([
      expect.objectContaining({
        id,
        completedAt: null,
        cancelledAt: toDate({ instant: at }),
        cancelReason: 'by_owner',
      }),
    ]);
    expect((await audits()).at(-1)).toMatchObject({
      actorId: 'olga',
      subjectId: 'pat',
      action: 'ownership_transfer_cancelled',
      details: {
        ownershipTransferId: id,
        effectiveAt: '2026-11-04T12:00:00.000Z',
        cancelReason: 'by_owner',
      },
      timestamp: toDate({ instant: at }),
    });
    expect(await grantsOf()).toEqual(UNCHANGED);
  });

  it('answers 409 for one already cancelled, and lets a new one start', async () => {
    const id = await pending();
    await cancel({ target: 'pat', id });

    const again = await cancel({ target: 'pat', id });

    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({
      error: 'OWNERSHIP_TRANSFER_NOT_PENDING',
      message: m.error_ownership_transfer_not_pending({}, { locale: 'pt-BR' }),
    });
    expect((await start({ target: 'ada' })).statusCode).toBe(201);
    expect(await audits()).toHaveLength(3);
  });

  it('audits the Owner who cancelled it, not the one who asked', async () => {
    const id = await pending();
    await reassignByHand('ada');
    // At the start's instant the two audit rows would have no order.
    setTestClock({ instant: after(HOUR_MS) });

    const res = await cancel({ as: 'ada', target: 'pat', id });

    expect(res.statusCode).toBe(204);
    const rows = await audits();
    expect(rows.map(({ action, actorId }) => [action, actorId])).toEqual([
      ['ownership_transfer_started', 'olga'],
      ['ownership_transfer_cancelled', 'ada'],
    ]);
  });

  it('is refused to an Admin and to the receiver', async () => {
    const id = await pending('ada');

    for (const as of ['ada', 'pat']) {
      const res = await cancel({ as, target: 'ada', id });
      expect([as, res.statusCode]).toEqual([as, 403]);
    }
    expect((await transfers())[0]?.cancelledAt).toBeNull();
  });

  it('answers 404 on another person’s page, for an unknown id and from another Church', async () => {
    const id = await pending();

    const answers = await Promise.all([
      cancel({ target: 'ada', id }),
      cancel({ target: 'pat', id: crypto.randomUUID() }),
      cancel({ as: 'bea', church: OTHER_CHURCH, target: 'pat', id }),
    ]);

    expect(answers.map((res) => res.statusCode)).toEqual([404, 404, 404]);
    expect((await transfers())[0]?.cancelledAt).toBeNull();
  });
});

/** Starts one to this person, as the Owner, and answers its id. */
async function startPending(target: string) {
  const res = await start({ target });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}

describe('the waiting transfer as Início reads it', () => {
  const read = async (as: string, church = CHURCH) => {
    const res = await server.call({
      as,
      church,
      method: 'GET',
      path: '/people/ownership-transfer',
    });
    expect([as, res.statusCode]).toEqual([as, 200]);
    return res.json();
  };
  const waiting = (id: string, target: string, canCancel: boolean) => ({
    pending: {
      id,
      receiver: { memberId: memberId(target), name: target },
      effectiveAt: '2026-11-04T12:00:00.000Z',
      canCancel,
    },
  });

  it('is only for the Owner, who can stop it, and the person who receives it', async () => {
    await person({ key: 'mia' });
    const id = await startPending('pat');

    expect(await read('olga')).toEqual(waiting(id, 'pat', true));
    expect(await read('pat')).toEqual(waiting(id, 'pat', false));
    // An Admin and a member who aren't in it, and another Church's Owner.
    expect(await read('ada')).toEqual({ pending: null });
    expect(await read('mia')).toEqual({ pending: null });
    expect(await read('bea', OTHER_CHURCH)).toEqual({ pending: null });
  });

  it('answers a receiver who is an Admin, still without the way to stop it', async () => {
    const id = await startPending('ada');

    expect(await read('ada')).toEqual(waiting(id, 'ada', false));
  });

  it('answers nobody once it is cancelled', async () => {
    const id = await startPending('pat');
    await cancel({ target: 'pat', id });

    expect(await read('olga')).toEqual({ pending: null });
    expect(await read('pat')).toEqual({ pending: null });
  });
});

const setWait = (value: unknown) =>
  db
    .insert(runtimeConfiguration)
    .values({ code: 'ownership_transfer_wait', value })
    .onConflictDoUpdate({ target: runtimeConfiguration.code, set: { value } });

/** What Grafana's error rules read: pino's level, not a plain line. */
const PINO_ERROR = 50;

const waitErrors = () =>
  server.logLines
    .filter(({ msg }) => msg?.includes('ownership_transfer_wait'))
    .map(({ level, msg }) => ({ level, msg }));

describe('the wait, a platform setting', () => {
  it('is the hours of the row', async () => {
    await setWait(48);

    const res = await start({ target: 'pat' });

    expect(res.json().effectiveAt).toBe('2026-11-05T12:00:00.000Z');
  });

  it('is the hours of the row up to a year, 8760', async () => {
    await setWait(8760);

    const res = await start({ target: 'pat' });

    expect(res.json().effectiveAt).toBe('2027-11-03T12:00:00.000Z');
    expect(waitErrors()).toEqual([]);
  });

  it.each([
    0,
    -1,
    1.5,
    8761,
    '48',
    'soon',
    null,
  ])('is 24 hours, with an error logged, for %j', async (value) => {
    await db.execute(
      sql`insert into runtime_configuration (code, value) values ('ownership_transfer_wait', ${JSON.stringify(value)}::jsonb)`,
    );

    const res = await start({ target: 'pat' });

    expect(res.json().effectiveAt).toBe('2026-11-04T12:00:00.000Z');
    expect(waitErrors()).toEqual([
      {
        level: PINO_ERROR,
        msg: '[OwnershipTransfer] ownership_transfer_wait is not a whole number of hours from 1 to 8760; using 24',
      },
    ]);
  });

  it('logs nothing with no row', async () => {
    await start({ target: 'pat' });

    expect(waitErrors()).toEqual([]);
  });

  it('logs nothing when a page reads a wrong one, and shows 24 hours', async () => {
    await setWait(0);

    expect(await ownership('olga', 'pat')).toEqual({
      pending: null,
      start: { canStart: true, waitHours: 24 },
    });
    expect(waitErrors()).toEqual([]);
  });

  it('is fixed at the start: changing it leaves a pending transfer alone', async () => {
    await setWait(48);
    await startPending('pat');
    await setWait(1);

    setTestClock({ instant: after(47 * HOUR_MS) });
    await runTimedWork();
    expect(await grantsOf()).toEqual(UNCHANGED);

    setTestClock({ instant: after(48 * HOUR_MS) });
    await runTimedWork();
    expect(await ownersOf()).toEqual(['pat']);
  });
});

/** One tick of the server's own Timed work, with every job it runs. */
const runTimedWork = (logError = (_message: string) => {}) =>
  server.root.timedWork.runner.runDue({ logError });

const jobRow = async () =>
  (await db.select().from(timedJob)).find(
    ({ name }) => name === 'ownership.complete-transfers',
  );

async function ownersOf(churchId = CHURCH) {
  return (await grantsOf(churchId))
    .filter((held) => held.endsWith(' owner'))
    .map((held) => held.split(' ')[0]);
}

/** The server's own manager, for what no request asks it. */
const transferManager = testOwnershipTransferManager({
  db,
  authorityManager: {} as never,
});

describe('taking effect', () => {
  it('changes nothing a minute before its time, then moves the Owner role and nothing else', async () => {
    const { id: ministryId } = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Worship',
    });
    await db.insert(accessGrant).values(
      ['olga', 'ada'].map((userId) => ({
        churchId: CHURCH,
        userId,
        ministryId,
        role: 'ministry-leader',
      })),
    );
    const id = await startPending('ada');

    setTestClock({ instant: after(DAY_MS - MINUTE_MS) });
    await runTimedWork();

    expect(await grantsOf()).toEqual(UNCHANGED);
    expect((await transfers())[0]?.completedAt).toBeNull();

    const at = after(DAY_MS);
    setTestClock({ instant: at });
    await runTimedWork();

    expect(await grantsOf()).toEqual([
      'ada finance',
      'ada owner',
      'olga admin',
      'olga finance',
    ]);
    const leaders = await db
      .select({ userId: accessGrant.userId })
      .from(accessGrant)
      .where(eq(accessGrant.ministryId, ministryId))
      .orderBy(asc(accessGrant.userId));
    expect(leaders).toEqual([{ userId: 'ada' }, { userId: 'olga' }]);
    expect(await grantsOf(OTHER_CHURCH)).toEqual(['bea owner']);
    expect(await transfers()).toEqual([
      expect.objectContaining({
        id,
        completedAt: toDate({ instant: at }),
        cancelledAt: null,
      }),
    ]);
    expect((await audits()).at(-1)).toMatchObject({
      churchId: CHURCH,
      actorId: 'olga',
      subjectId: 'ada',
      action: 'ownership_transfer_completed',
      details: {
        ownershipTransferId: id,
        effectiveAt: at,
        receiverLostAdmin: true,
      },
      correlationId: id,
      timestamp: toDate({ instant: at }),
    });
  });

  it('is read again under the lock: one asked for too early changes nothing', async () => {
    const id = await startPending('pat');
    setTestClock({ instant: after(DAY_MS - 1) });
    const churchId = ChurchId.from(CHURCH);

    await transferManager.complete({ id, churchId });
    expect(await grantsOf()).toEqual(UNCHANGED);

    setTestClock({ instant: after(DAY_MS) });
    await transferManager.complete({ id, churchId });
    expect(await ownersOf()).toEqual(['pat']);
  });

  it('gives the Church to a plain member, who may hand it on, and the previous Owner may not', async () => {
    const id = await startPending('pat');
    setTestClock({ instant: after(DAY_MS) });
    await runTimedWork();

    expect(await grantsOf()).toEqual([
      'ada admin',
      'ada finance',
      'olga admin',
      'olga finance',
      'pat owner',
    ]);
    expect((await audits()).at(-1)?.details).toMatchObject({
      receiverLostAdmin: false,
    });
    expect((await start({ target: 'ada' })).statusCode).toBe(403);
    const late = await cancel({ as: 'pat', target: 'pat', id });
    expect([late.statusCode, late.json().error]).toEqual([
      409,
      'OWNERSHIP_TRANSFER_NOT_PENDING',
    ]);
    expect((await start({ as: 'pat', target: 'ada' })).statusCode).toBe(201);
  });

  it('refuses the previous Owner who cancels after it took effect with 403, as any Admin', async () => {
    const id = await startPending('pat');
    setTestClock({ instant: after(DAY_MS) });
    await runTimedWork();

    const late = await cancel({ as: 'olga', target: 'pat', id });

    // One already waiting for the lock is told 409 instead (race 1).
    expect([late.statusCode, late.json().error]).toEqual([403, 'FORBIDDEN']);
    expect(await ownersOf()).toEqual(['pat']);
  });

  it('reads the longest due first, whatever the batch, and ties by id', async () => {
    const third = '95555555-5555-4555-8555-000000000000';
    await buildChurch({
      db,
      id: third,
      name: 'transfer-c',
      slug: 'transfer-c',
      timezone: 'UTC',
    });
    const row = (churchId: string, last: string, hours: number) => ({
      id: `a1744000-0000-4000-8000-00000000000${last}`,
      churchId,
      requestedById: 'olga',
      receiverId: 'pat',
      requestedAt: toDate({ instant: NOW }),
      effectiveAt: toDate({ instant: after(hours * HOUR_MS) }),
    });
    await db
      .insert(ownershipTransfer)
      .values([
        row(CHURCH, '2', 2),
        row(OTHER_CHURCH, '1', 2),
        row(third, '3', 1),
      ]);
    setTestClock({ instant: after(DAY_MS) });

    for (const completionBatchSize of [1, 2, 20]) {
      const order: string[] = [];
      await new CompleteOwnershipTransfersJob({
        ownershipTransferRepository: new DrizzleOwnershipTransferRepository({
          db,
        }),
        ownershipTransferManager: {
          complete: async ({ id }) => {
            order.push(id.slice(-1));
          },
        },
        policy: { ...appConfig.ownershipTransfer, completionBatchSize },
      }).run();
      expect(order).toEqual(['3', '1', '2']);
    }
  });

  it('runs at most once a minute', async () => {
    await runTimedWork();
    await startPending('pat');
    await db
      .update(ownershipTransfer)
      .set({ effectiveAt: toDate({ instant: NOW }) });

    setTestClock({ instant: after(MINUTE_MS - 1) });
    await runTimedWork();
    expect(await ownersOf()).toEqual(['olga']);

    setTestClock({ instant: after(MINUTE_MS) });
    await runTimedWork();
    expect(await ownersOf()).toEqual(['pat']);
  });

  it('cancels it when the receiver is no longer a Church Member', async () => {
    await startPending('pat');
    await db.delete(member).where(eq(member.id, memberId('pat')));
    setTestClock({ instant: after(DAY_MS) });

    await runTimedWork();

    expect(await grantsOf()).toEqual(UNCHANGED);
    expect(await transfers()).toEqual([
      expect.objectContaining({
        completedAt: null,
        cancelReason: 'receiver_left',
      }),
    ]);
    expect((await audits()).at(-1)).toMatchObject({
      actorId: 'olga',
      subjectId: 'pat',
      action: 'ownership_transfer_cancelled',
      details: { cancelReason: 'receiver_left' },
    });
    expect((await jobRow())?.attempts).toBe(0);
  });

  it('cancels it when the person who asked is no longer the Owner', async () => {
    await startPending('pat');
    await reassignByHand('ada');
    setTestClock({ instant: after(DAY_MS) });

    await runTimedWork();

    expect(await ownersOf()).toEqual(['ada']);
    expect((await transfers())[0]?.cancelReason).toBe('owner_changed');
    expect((await audits()).at(-1)).toMatchObject({
      actorId: 'olga',
      action: 'ownership_transfer_cancelled',
    });
  });

  it('shows everyone the old Owner until it commits, and never makes a new admin Owner', async () => {
    await startPending('ada');
    setTestClock({ instant: after(DAY_MS) });
    const holder = await connect();
    try {
      // The completion moves the grants, then waits here to write its audit.
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE identity_audit IN SHARE MODE');
      const running = runTimedWork();
      await waitForWaiters({ holder, count: 1, query: 'identity_audit' });

      expect(await grantsOf()).toEqual(UNCHANGED);
      // An accepted admin invitation takes no Church lock.
      await grantChurchAdmin({ db, churchId: CHURCH, userId: 'pat' });

      await holder.query('COMMIT');
      await running;
    } finally {
      await holder.end();
    }
    expect(await grantsOf()).toEqual([
      'ada finance',
      'ada owner',
      'olga admin',
      'olga finance',
      'pat admin',
    ]);
  });
});

describe('a transfer that fails', () => {
  /** Church ids whose completion the database refuses, after the grants moved. */
  async function failCompletionsOf(churchIds: string[]) {
    await db.execute(
      sql.raw(`
        CREATE OR REPLACE FUNCTION test_fail_completion() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'completion refused'; END; $$ LANGUAGE plpgsql;
        CREATE OR REPLACE TRIGGER test_fail_completion BEFORE INSERT ON identity_audit
        FOR EACH ROW WHEN (NEW.action::text = 'ownership_transfer_completed'
          AND NEW.church_id IN (${churchIds.map((id) => `'${id}'`).join(', ')}))
        EXECUTE FUNCTION test_fail_completion()`),
    );
  }

  const allowCompletions = () =>
    db.execute(sql`DROP FUNCTION IF EXISTS test_fail_completion() CASCADE`);

  afterEach(allowCompletions);

  it('leaves its Church as it was, counts the run as failed, and is tried again', async () => {
    await startPending('ada');
    await failCompletionsOf([CHURCH]);
    setTestClock({ instant: after(DAY_MS) });

    await runTimedWork();

    expect(await grantsOf()).toEqual(UNCHANGED);
    expect(await transfers()).toEqual([
      expect.objectContaining({ completedAt: null, cancelledAt: null }),
    ]);
    expect(await audits()).toHaveLength(1);
    expect(await jobRow()).toMatchObject({
      attempts: 1,
      lastError: 'DrizzleQueryError',
      claimedAt: null,
    });

    await allowCompletions();
    setTestClock({ instant: after(DAY_MS + MINUTE_MS) });
    await runTimedWork();

    expect(await ownersOf()).toEqual(['ada']);
    expect(await jobRow()).toMatchObject({ attempts: 0, lastError: null });
  });

  it('never holds up another Church, even with more of them than a batch holds', async () => {
    const { completionBatchSize } = appConfig.ownershipTransfer;
    const failing = Array.from(
      { length: 2 * completionBatchSize + 1 },
      (_, index) =>
        `95555555-5555-4555-8555-${String(index).padStart(12, '0')}`,
    );
    for (const [index, id] of failing.entries()) {
      await buildChurch({
        db,
        id,
        name: `failing-${index}`,
        slug: `failing-${index}`,
        timezone: 'UTC',
      });
    }
    const people = ['ana', 'bia'];
    for (const key of people) {
      await buildUser({ db, id: key, name: key, email: `${key}@fail.test` });
    }
    await db.insert(member).values(
      failing.flatMap((organizationId) =>
        people.map((userId) => ({
          id: crypto.randomUUID(),
          organizationId,
          userId,
        })),
      ),
    );
    await db
      .insert(accessGrant)
      .values(
        failing.map((churchId) => ({ churchId, userId: 'ana', role: 'owner' })),
      );
    // All due at one moment, before the healthy Church's.
    await db.insert(ownershipTransfer).values(
      failing.map((churchId) => ({
        churchId,
        requestedById: 'ana',
        receiverId: 'bia',
        requestedAt: toDate({ instant: NOW }),
        effectiveAt: toDate({ instant: after(HOUR_MS) }),
      })),
    );
    await startPending('ada');
    await failCompletionsOf(failing);
    setTestClock({ instant: after(DAY_MS) });

    await runTimedWork();

    expect(await ownersOf()).toEqual(['ada']);
    expect((await jobRow())?.attempts).toBe(1);
    const owners = await db
      .select({ userId: accessGrant.userId })
      .from(accessGrant)
      .where(eq(accessGrant.userId, 'ana'));
    expect(owners).toHaveLength(failing.length);
    const pending = await db
      .select()
      .from(ownershipTransfer)
      .where(isNull(ownershipTransfer.completedAt));
    expect(pending).toHaveLength(failing.length);
  });

  it('goes past a Church whose lock is held for long, and completes it later', async () => {
    await person({ key: 'ben', church: OTHER_CHURCH });
    await startPending('ada');
    setTestClock({ instant: after(MINUTE_MS) });
    const elsewhere = await start({
      as: 'bea',
      church: OTHER_CHURCH,
      target: 'ben',
    });
    expect(elsewhere.statusCode).toBe(201);
    setTestClock({ instant: after(DAY_MS + MINUTE_MS) });
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        [CHURCH],
      );
      // Nothing but a completion gives up: this one waits as long as it takes.
      const granting = server
        .call({
          as: 'olga',
          church: CHURCH,
          method: 'POST',
          path: `/people/${memberId('pat')}/access-roles`,
          payload: { role: 'admin', ministryId: null },
        })
        .then((res) => res.statusCode);
      const began = performance.now();

      await runTimedWork();

      // The test pool's own limit is 15 seconds.
      expect(performance.now() - began).toBeLessThan(10_000);
      expect(await ownersOf(OTHER_CHURCH)).toEqual(['ben']);
      expect(await ownersOf()).toEqual(['olga']);
      expect((await jobRow())?.attempts).toBe(1);

      await holder.query('COMMIT');
      expect(await granting).toBe(200);
    } finally {
      await holder.end();
    }
    setTestClock({ instant: after(DAY_MS + 2 * MINUTE_MS) });
    await runTimedWork();

    expect(await ownersOf()).toEqual(['ada']);
    expect((await jobRow())?.attempts).toBe(0);
  });

  it('keeps that limit to its own transaction', async () => {
    const limits = async () => {
      // Two at once take both connections of the pool.
      const read = sql`select current_setting('lock_timeout') as held, pg_sleep(0.1)`;
      const answers = await Promise.all([db.execute(read), db.execute(read)]);
      return answers.map(({ rows }) => rows[0]?.held);
    };
    const before = await limits();
    const id = await startPending('pat');
    setTestClock({ instant: after(DAY_MS) });

    await transferManager.complete({ id, churchId: ChurchId.from(CHURCH) });

    expect(await ownersOf()).toEqual(['pat']);
    expect(await limits()).toEqual(before);
  });

  it('reaches the alert for a job that keeps failing', async () => {
    await startPending('ada');
    await failCompletionsOf([CHURCH]);
    const lines: string[] = [];
    const { reportAfterFailures } = appConfig.timedWork;
    for (let run = 0; run < reportAfterFailures; run += 1) {
      setTestClock({ instant: after(DAY_MS + run * MINUTE_MS) });
      await runTimedWork((line) => lines.push(line));
    }

    expect(lines).toEqual([
      '[TimedWork] job ownership.complete-transfers failed 5 times in a row: DrizzleQueryError',
    ]);
  });
});

const ownership = async (as: string, target: string) => {
  const res = await server.call({
    as,
    church: CHURCH,
    method: 'GET',
    path: `/people/${memberId(target)}`,
  });
  expect(res.statusCode).toBe(200);
  return res.json().churchAccess?.ownershipTransfer;
};

describe('what getPerson says of it', () => {
  it('tells the Owner they may start one, and the wait, on anybody else’s page', async () => {
    await setWait(36);

    expect(await ownership('olga', 'pat')).toEqual({
      pending: null,
      start: { canStart: true, waitHours: 36 },
    });
    expect(await ownership('olga', 'olga')).toEqual({
      pending: null,
      start: null,
    });
    expect(await ownership('ada', 'pat')).toEqual({
      pending: null,
      start: null,
    });
  });

  it('carries the pending one on the Owner’s and the receiver’s page alone', async () => {
    const id = await startPending('pat');
    const pending = {
      id,
      receiver: { memberId: memberId('pat'), name: 'pat' },
      effectiveAt: '2026-11-04T12:00:00.000Z',
    };
    const cannotStart = { canStart: false, waitHours: 24 };

    expect(await ownership('olga', 'olga')).toEqual({
      pending: { ...pending, canCancel: true },
      start: null,
    });
    expect(await ownership('olga', 'pat')).toEqual({
      pending: { ...pending, canCancel: true },
      start: cannotStart,
    });
    expect(await ownership('olga', 'ada')).toEqual({
      pending: null,
      start: cannotStart,
    });
    for (const target of ['olga', 'pat']) {
      expect(await ownership('ada', target)).toEqual({
        pending: { ...pending, canCancel: false },
        start: null,
      });
    }
    expect(await ownership('ada', 'ada')).toEqual({
      pending: null,
      start: null,
    });
  });

  it('carries it no more once it is cancelled or completed', async () => {
    const id = await startPending('pat');
    await cancel({ target: 'pat', id });
    expect((await ownership('ada', 'olga')).pending).toBeNull();

    await startPending('pat');
    setTestClock({ instant: after(DAY_MS) });
    await runTimedWork();
    expect((await ownership('ada', 'olga')).pending).toBeNull();
    expect((await ownership('ada', 'pat')).pending).toBeNull();
  });
});

async function connect() {
  const client = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await client.connect();
  return client;
}

interface WaitForWaitersInput {
  holder: pg.Client;
  count: number;
  /** Part of the waiting statement. */
  query: string;
}

async function waitForWaiters({ holder, count, query }: WaitForWaitersInput) {
  await expect
    .poll(
      async () => {
        // The holder's own transaction would otherwise see one frozen snapshot.
        await holder.query('SELECT pg_stat_clear_snapshot()');
        const { rows } = await holder.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query ILIKE $1`,
          [`%${query}%`],
        );
        return rows[0].waiting;
      },
      { timeout: 10_000, interval: 20 },
    )
    .toBe(count);
}

describe('races on one Church', () => {
  type Racer = () => Promise<unknown>;

  /** One run of the job, without Timed work's claim: two of these overlap. */
  const runJob = () =>
    new CompleteOwnershipTransfersJob({
      ownershipTransferRepository: new DrizzleOwnershipTransferRepository({
        db,
      }),
      ownershipTransferManager: transferManager,
      policy: appConfig.ownershipTransfer,
    }).run();

  /**
   * Holds the Church lock until every racer waits for it, each queued behind
   * the one before, so they overlap for sure and run in the order given.
   */
  async function race<T extends Racer[]>(
    ...racers: T
  ): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
    const holder = await connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        [CHURCH],
      );
      const running: Promise<unknown>[] = [];
      for (const racer of racers) {
        running.push(racer());
        await waitForWaiters({
          holder,
          count: running.length,
          query: 'from "church"%for no key update',
        });
      }
      await holder.query('COMMIT');
      return (await Promise.all(running)) as never;
    } finally {
      await holder.end();
    }
  }

  /** A due transfer to this person, waiting for the job. */
  async function due(target: string) {
    const id = await startPending(target);
    setTestClock({ instant: after(DAY_MS) });
    return id;
  }

  const actions = async () =>
    (await audits()).map(({ action }) => action).toSorted();

  afterEach(async () => {
    expect(await ownersOf()).toHaveLength(1);
    for (const { completedAt, cancelledAt } of await transfers()) {
      expect(completedAt && cancelledAt).toBeNull();
    }
  });

  describe('1. the Owner cancels while the job completes it', () => {
    it('cancelled first: the Owner stays', async () => {
      const id = await due('pat');

      const [res] = await race(() => cancel({ target: 'pat', id }), runJob);

      expect(res.statusCode).toBe(204);
      expect(await grantsOf()).toEqual(UNCHANGED);
      expect(await actions()).toEqual([
        'ownership_transfer_cancelled',
        'ownership_transfer_started',
      ]);
    });

    it('completed first: the cancel is told so', async () => {
      const id = await due('pat');

      const [, res] = await race(runJob, () => cancel({ target: 'pat', id }));

      expect([res.statusCode, res.json().error]).toEqual([
        409,
        'OWNERSHIP_TRANSFER_NOT_PENDING',
      ]);
      expect(await ownersOf()).toEqual(['pat']);
      expect(await actions()).toEqual([
        'ownership_transfer_completed',
        'ownership_transfer_started',
      ]);
    });
  });

  describe('2. the receiver’s membership ends while the job completes it', () => {
    interface EndMembershipInput {
      key: string;
      /** Whether the code that ends it cancels the transfer, as it must. */
      cancels: boolean;
    }

    /** As whoever first ends one must: Church lock, never the Owner. */
    const endMembership =
      ({ key, cancels }: EndMembershipInput) =>
      () =>
        db.transaction(async (tx) => {
          await tx
            .select({ id: church.id })
            .from(church)
            .where(eq(church.id, CHURCH))
            .for('no key update');
          const [owner] = await tx
            .select({ userId: accessGrant.userId })
            .from(accessGrant)
            .where(
              and(
                eq(accessGrant.churchId, CHURCH),
                eq(accessGrant.role, 'owner'),
              ),
            );
          if (owner?.userId === key) return 'is-owner';
          if (cancels) {
            await new DrizzleUnitOfWork({ db: tx }).run((context) =>
              transferManager.cancelForDepartedReceiver({
                churchId: ChurchId.from(CHURCH),
                userId: UserId.from(key),
                tx: context,
              }),
            );
          }
          await tx
            .delete(accessGrant)
            .where(
              and(
                eq(accessGrant.churchId, CHURCH),
                eq(accessGrant.userId, key),
              ),
            );
          await tx.delete(member).where(eq(member.id, memberId(key)));
          return 'ended';
        });

    it.each([
      true,
      false,
    ])('ended first: the previous Owner stays (cancelled with it: %s)', async (cancels) => {
      await due('ada');

      const [ended] = await race(
        endMembership({ key: 'ada', cancels }),
        runJob,
      );

      expect(ended).toBe('ended');
      expect(await grantsOf()).toEqual(['olga finance', 'olga owner']);
      expect((await transfers())[0]?.cancelReason).toBe('receiver_left');
      expect(await actions()).toEqual([
        'ownership_transfer_cancelled',
        'ownership_transfer_started',
      ]);
    });

    it('completed first: the receiver is Owner, and a member', async () => {
      await due('ada');

      const [, ended] = await race(
        runJob,
        endMembership({ key: 'ada', cancels: true }),
      );

      expect(ended).toBe('is-owner');
      expect(await ownersOf()).toEqual(['ada']);
      expect((await transfers())[0]?.completedAt).not.toBeNull();
      const [stillMember] = await db
        .select()
        .from(member)
        .where(eq(member.id, memberId('ada')));
      expect(stillMember).toBeDefined();
    });

    it('cancels nothing when somebody else leaves', async () => {
      await due('pat');

      await race(endMembership({ key: 'ada', cancels: true }));

      expect((await transfers())[0]?.cancelledAt).toBeNull();
    });
  });

  describe('3. two starts at once, to different people', () => {
    it.each([
      ['pat', 'ada'],
      ['ada', 'pat'],
    ])('to %s first, then %s: the first is pending', async (first, second) => {
      const answers = await race(
        () => start({ target: first }),
        () => start({ target: second }),
      );

      expect(answers.map((res) => res.statusCode)).toEqual([201, 409]);
      expect(answers[1].json().error).toBe('OWNERSHIP_TRANSFER_PENDING');
      expect((await transfers()).map(({ receiverId }) => receiverId)).toEqual([
        first,
      ]);
      expect(await actions()).toEqual(['ownership_transfer_started']);
    });
  });

  it('4. two runs of the job: it completes once', async () => {
    await due('ada');

    await race(runJob, runJob);

    expect(await grantsOf()).toEqual([
      'ada finance',
      'ada owner',
      'olga admin',
      'olga finance',
    ]);
    expect(await actions()).toEqual([
      'ownership_transfer_completed',
      'ownership_transfer_started',
    ]);
  });

  const adminRole = (method: 'POST' | 'DELETE', target: string) => () =>
    server.call({
      as: 'olga',
      church: CHURCH,
      method,
      path: `/people/${memberId(target)}/access-roles`,
      payload: { role: 'admin', ministryId: null },
    });

  /** What the People list shows: who each role's filter lists, the badges and the count. */
  async function shown() {
    const list = async (query: string) => {
      const res = await server.call({
        as: 'olga',
        church: CHURCH,
        method: 'GET',
        path: `/people/${query}`,
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    };
    const all = await list('');
    const idsOf = (items: { id: string }[]) =>
      items.map(({ id }) => id).toSorted();
    return {
      ownerBadges: idsOf(
        all.items.filter((item: { isOwner: boolean }) => item.isOwner),
      ),
      adminBadges: idsOf(
        all.items.filter((item: { isAdmin: boolean }) => item.isAdmin),
      ),
      adminCount: all.counts.admins,
      ownerFilter: idsOf((await list('?access=owner')).items),
      adminFilter: idsOf((await list('?access=admin')).items),
    };
  }

  /** The receiver is Owner and nothing more; `admins` hold Administrador. */
  const shownWith = (owner: string, admins: string[]) => ({
    ownerBadges: [memberId(owner)],
    adminBadges: admins.map(memberId),
    adminCount: admins.length,
    ownerFilter: [memberId(owner)],
    adminFilter: admins.map(memberId),
  });

  describe('5. the receiver is given Administrador while the job completes it', () => {
    it('given first: they lose it by becoming Owner', async () => {
      await due('pat');

      const [res] = await race(adminRole('POST', 'pat'), runJob);

      expect(res.statusCode).toBe(200);
      expect(await grantsOf()).toEqual([
        'ada admin',
        'ada finance',
        'olga admin',
        'olga finance',
        'pat owner',
      ]);
      expect(await shown()).toEqual(shownWith('pat', ['ada', 'olga']));
    });

    it('completed first: the Owner is not given it', async () => {
      await due('pat');

      const [, res] = await race(runJob, adminRole('POST', 'pat'));

      expect([res.statusCode, res.json().error]).toEqual([
        409,
        'CHURCH_OWNER_ROLE_FIXED',
      ]);
      expect(await shown()).toEqual(shownWith('pat', ['ada', 'olga']));
    });
  });

  describe('6. Administrador is taken from the receiver while the job completes it', () => {
    it('taken first: they become Owner', async () => {
      await due('ada');

      const [res] = await race(adminRole('DELETE', 'ada'), runJob);

      expect(res.statusCode).toBe(200);
      expect(await shown()).toEqual(shownWith('ada', ['olga']));
    });

    it('completed first: they keep Owner', async () => {
      await due('ada');

      const [, res] = await race(runJob, adminRole('DELETE', 'ada'));

      expect([res.statusCode, res.json().error]).toEqual([
        409,
        'CHURCH_OWNER_ROLE_FIXED',
      ]);
      expect(await shown()).toEqual(shownWith('ada', ['olga']));
    });
  });

  describe('7. a cancel followed at once by a new start, while the job runs', () => {
    const pendingReceivers = async () =>
      (await transfers())
        .filter((row) => !row.completedAt && !row.cancelledAt)
        .map((row) => row.receiverId);

    it('before the job: the new one waits its own time', async () => {
      const id = await due('pat');

      const [cancelled, started] = await race(
        () => cancel({ target: 'pat', id }),
        () => start({ target: 'ada' }),
        runJob,
      );

      expect([cancelled.statusCode, started.statusCode]).toEqual([204, 201]);
      expect(await grantsOf()).toEqual(UNCHANGED);
      expect(await pendingReceivers()).toEqual(['ada']);
    });

    it('around the job: the same', async () => {
      const id = await due('pat');

      const [cancelled, , started] = await race(
        () => cancel({ target: 'pat', id }),
        runJob,
        () => start({ target: 'ada' }),
      );

      expect([cancelled.statusCode, started.statusCode]).toEqual([204, 201]);
      expect(await grantsOf()).toEqual(UNCHANGED);
      expect(await pendingReceivers()).toEqual(['ada']);
    });

    it('after the job: both are refused', async () => {
      const id = await due('pat');

      const [, cancelled, started] = await race(
        runJob,
        () => cancel({ target: 'pat', id }),
        () => start({ target: 'ada' }),
      );

      expect([cancelled.statusCode, started.statusCode]).toEqual([409, 403]);
      expect(await ownersOf()).toEqual(['pat']);
      expect(await pendingReceivers()).toEqual([]);
    });
  });

  describe('8. the receiver accepts an admin invitation while the job completes it', () => {
    const invitationId = ChurchInvitationId.from('race-8-invitation');
    const redemption = new DrizzleRedemptionRepository({
      db,
      volunteerRepository: {} as never,
    });
    const handedToPat = [
      'ada admin',
      'ada finance',
      'olga admin',
      'olga finance',
      'pat owner',
    ];

    /** Written directly: the app refuses such an invitation to a member. */
    const invitePat = () =>
      db.insert(invitation).values({
        id: invitationId,
        organizationId: CHURCH,
        email: 'pat@transfer.test',
        inviterId: 'olga',
        offeredAccessRole: 'admin',
        // As Better Auth leaves it, before the app's own half of accepting.
        status: 'accepted',
        expiresAt: toDate({ instant: after(7 * DAY_MS) }),
      });

    /** The acceptance's own write, which takes no Church lock. */
    const accept = (beforeCommit = async () => {}) =>
      new DrizzleUnitOfWork({ db }).run(async (tx) => {
        await redemption.recordChurchInvitationAcceptance({
          churchId: ChurchId.from(CHURCH),
          churchInvitationId: invitationId,
          userId: UserId.from('pat'),
          acceptedAt: toDate({ instant: after(DAY_MS) }),
          tx,
        });
        await beforeCommit();
      });

    const waitForGrant = (holder: pg.Client) =>
      waitForWaiters({ holder, count: 1, query: 'insert into "access_grant"' });

    it('accepted first: that run fails, and the next completes it', async () => {
      await invitePat();
      await due('pat');
      const watcher = await connect();
      let running: Promise<unknown> = Promise.resolve();
      try {
        // Uncommitted, the grant is invisible to the job, which waits for it.
        await accept(async () => {
          running = runJob().catch((error: unknown) => error);
          await waitForGrant(watcher);
        });
        expect(await running).toMatchObject({
          cause: { constraint: 'access_grant_owner_or_admin_idx' },
        });
      } finally {
        await watcher.end();
      }
      expect(await grantsOf()).toEqual([...UNCHANGED, 'pat admin']);
      expect((await transfers())[0]?.completedAt).toBeNull();

      await runJob();

      expect(await grantsOf()).toEqual(handedToPat);
      expect((await transfers())[0]?.completedAt).not.toBeNull();
      expect(await shown()).toEqual(shownWith('pat', ['ada', 'olga']));
    });

    it('completed first: the acceptance gives the Owner nothing', async () => {
      await invitePat();
      await due('pat');
      const holder = await connect();
      try {
        // The completion moves the grants, then waits here to write its audit.
        await holder.query('BEGIN');
        await holder.query('LOCK TABLE identity_audit IN SHARE MODE');
        const running = runJob();
        await waitForWaiters({ holder, count: 1, query: 'identity_audit' });
        const accepting = accept();
        await waitForGrant(holder);
        await holder.query('COMMIT');
        await Promise.all([running, accepting]);
      } finally {
        await holder.end();
      }

      expect(await grantsOf()).toEqual(handedToPat);
      expect((await transfers())[0]?.completedAt).not.toBeNull();
      expect(await shown()).toEqual(shownWith('pat', ['ada', 'olga']));
    });
  });
});
