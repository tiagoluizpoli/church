import { appConfig } from '@church/app-config';
import {
  accessGrant,
  invitation,
  member,
  notification,
  outboxMessage,
  ownershipTransfer,
  transferChurchOwner,
} from '@church/db';
import {
  addMilliseconds,
  type Instant,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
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
import {
  connect,
  raceOnChurchLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const CHURCH = '95555555-5555-4555-8555-555555555555';
const NOW = parseInstant({ value: '2026-11-03T12:00:00.000Z' });
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const OUTBOX_BATCH = 50;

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
  roles?: string[];
}

const memberId = (key: string) => `m-${key}`;
const emailOf = (key: string) => `${key}@notices.test`;

async function person({ key, roles = [] }: PersonInput) {
  await buildUser({ db, id: key, name: `${key} Silva`, email: emailOf(key) });
  await buildChurchMembership({
    db,
    id: memberId(key),
    churchId: CHURCH,
    userId: key,
    accessLevel: 'member',
  });
  for (const role of roles) {
    await db
      .insert(accessGrant)
      .values({ churchId: CHURCH, userId: key, role });
  }
}

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  server.emailSender.delivered.length = 0;
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja da Paz',
    slug: 'igreja-da-paz',
    timezone: 'America/Sao_Paulo',
  });
  await person({ key: 'olga', roles: ['owner'] });
  await person({ key: 'ada', roles: ['admin'] });
  await person({ key: 'pat' });
});

afterEach(() => {
  resetClock();
});

const start = (target: string) =>
  server.call({
    as: 'olga',
    church: CHURCH,
    method: 'POST',
    path: `/people/${memberId(target)}/ownership-transfer`,
  });

/** Delivers everything queued, outside every change's transaction. */
async function drain() {
  const result = await server.root.outboxDrainer.drainOnce({
    limit: OUTBOX_BATCH,
  });
  expect(result.failed).toBe(0);
}

interface InboxRow {
  kind: string;
  category: string;
  data: Record<string, unknown>;
}

/** A person's own inbox, as the bell lists it: `kind` and its data. */
async function inbox(as: string, query = '') {
  const res = await server.call({
    as,
    church: CHURCH,
    method: 'GET',
    path: `/notifications${query}`,
  });
  expect(res.statusCode).toBe(200);
  return (res.json().items as InboxRow[]).map(({ kind, category, data }) => ({
    kind,
    category,
    data,
  }));
}

/** Each email sent, as whom it went to and which kind it is. */
const emails = () =>
  server.emailSender.delivered.map(({ payload }) => ({
    to: payload.to,
    kind: payload.kind,
  }));

interface CancelInput {
  as?: string;
  target: string;
  id: string;
}

const cancel = ({ as = 'olga', target, id }: CancelInput) =>
  server.call({
    as,
    church: CHURCH,
    method: 'DELETE',
    path: `/people/${memberId(target)}/ownership-transfer/${id}`,
  });

/** Starts one to this person, as the Owner, and answers its id. */
async function startPending(target: string) {
  const res = await start(target);
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}

/** A transfer to this person, due now, with its start already delivered. */
async function due(target: string) {
  const id = await startPending(target);
  await drain();
  server.emailSender.delivered.length = 0;
  setTestClock({ instant: after(DAY_MS) });
  return id;
}

/** One tick of the server's own Timed work, with every job it runs. */
const runTimedWork = () =>
  server.root.timedWork.runner.runDue({ logError: () => {} });

/** The server's own manager, for what no request asks it. */
const transferManager = testOwnershipTransferManager({
  db,
  authorityManager: {} as never,
});

/** One run of the job, without Timed work's claim: two of these overlap. */
const runJob = () =>
  new CompleteOwnershipTransfersJob({
    ownershipTransferRepository: new DrizzleOwnershipTransferRepository({ db }),
    ownershipTransferManager: transferManager,
    policy: appConfig.ownershipTransfer,
  }).run();

/** Makes somebody else the Owner by other means than a transfer. */
const reassignByHand = (userId: string) =>
  db.transaction((tx) =>
    transferChurchOwner({
      db: tx,
      churchId: CHURCH,
      fromUserId: 'olga',
      toUserId: userId,
    }),
  );

/** What the outbox holds of a transfer, as `kind userId`, in any order. */
async function queued() {
  const rows = await db
    .select({ payload: outboxMessage.payload })
    .from(outboxMessage)
    .orderBy(asc(outboxMessage.id));
  return rows
    .map(({ payload }) => payload as QueuedPayload)
    .filter(({ kind }) => kind.startsWith('ownership_transfer_'))
    .map(({ kind, to }) => `${kind} ${to.userId}`)
    .toSorted();
}

interface QueuedPayload {
  kind: string;
  to: { userId: string };
}

/** One full set for a moment: each person's notice and the Owner's email. */
const setOf = (moment: string) =>
  [
    `ownership_transfer_${moment} olga`,
    `ownership_transfer_${moment} pat`,
    `ownership_transfer_${moment}_email olga`,
  ].toSorted();

const kindsIn = async (as: string, query = '') =>
  (await inbox(as, query)).map(({ kind }) => kind);

describe('the Ownership Transfer Notifications', () => {
  it('started: the Owner gets a Notification and an email, the receiver a Notification only', async () => {
    const id = await startPending('pat');

    await drain();

    expect(await inbox('olga')).toEqual([
      {
        kind: 'ownership_transfer_started',
        category: 'church',
        data: {
          ownershipTransferId: id,
          audience: 'requester',
          requesterName: 'olga Silva',
          receiverName: 'pat Silva',
          receiverMemberId: memberId('pat'),
          effectiveAt: after(DAY_MS),
          churchTimezone: 'America/Sao_Paulo',
        },
      },
    ]);
    expect(await inbox('pat')).toEqual([
      {
        kind: 'ownership_transfer_started',
        category: 'church',
        data: {
          ownershipTransferId: id,
          audience: 'receiver',
          requesterName: 'olga Silva',
          receiverName: 'pat Silva',
          receiverMemberId: memberId('pat'),
          effectiveAt: after(DAY_MS),
          churchTimezone: 'America/Sao_Paulo',
        },
      },
    ]);
    expect(await inbox('ada')).toEqual([]);
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.started' },
    ]);
  });

  it('the first email says who, when, how to cancel, and what to do if it was not them', async () => {
    await startPending('pat');

    await drain();

    const [sent] = server.emailSender.delivered;
    expect(sent?.request.subject).toBe(
      'Você pediu para passar a igreja para pat Silva',
    );
    // 12:00 UTC is 09:00 in São Paulo.
    expect(sent?.request.text).toContain('04/11/2026 09:00');
    expect(sent?.request.text).toContain('Cancelar');
    expect(sent?.request.text).toContain('senha');
    expect(sent?.request.text).toContain(
      `/app/people/${memberId('pat')}/access?church=${CHURCH}`,
    );
  });

  it('took effect: both are told, and the email goes to the previous Owner, not the new one', async () => {
    const id = await due('pat');

    await runTimedWork();
    await drain();

    expect(await inbox('olga')).toEqual([
      {
        kind: 'ownership_transfer_completed',
        category: 'church',
        data: expect.objectContaining({
          ownershipTransferId: id,
          audience: 'requester',
          receiverMemberId: memberId('pat'),
        }),
      },
      expect.objectContaining({ kind: 'ownership_transfer_started' }),
    ]);
    expect(await inbox('pat')).toEqual([
      {
        kind: 'ownership_transfer_completed',
        category: 'church',
        data: expect.objectContaining({
          ownershipTransferId: id,
          audience: 'receiver',
          receiverMemberId: memberId('pat'),
        }),
      },
      expect.objectContaining({ kind: 'ownership_transfer_started' }),
    ]);
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.completed' },
    ]);
  });

  it('cancelled by the Owner: both are told, and the Owner emailed', async () => {
    const id = await due('pat');

    expect((await cancel({ target: 'pat', id })).statusCode).toBe(204);
    await drain();

    const told = {
      kind: 'ownership_transfer_cancelled',
      category: 'church',
      data: {
        ownershipTransferId: id,
        audience: 'requester',
        requesterName: 'olga Silva',
        receiverName: 'pat Silva',
        receiverMemberId: memberId('pat'),
        effectiveAt: after(DAY_MS),
        churchTimezone: 'America/Sao_Paulo',
        cancelReason: 'by_owner',
      },
    };
    expect((await inbox('olga'))[0]).toEqual(told);
    expect((await inbox('pat'))[0]).toEqual({
      ...told,
      data: { ...told.data, audience: 'receiver' },
    });
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.cancelled' },
    ]);
  });

  it('cancelled by another Owner after a reassignment by hand: the Owner who asked is emailed, and told who', async () => {
    const id = await due('pat');
    await reassignByHand('ada');

    expect((await cancel({ as: 'ada', target: 'pat', id })).statusCode).toBe(
      204,
    );
    await drain();

    expect((await inbox('olga'))[0]?.data).toMatchObject({
      audience: 'requester',
      cancelReason: 'by_owner',
      cancelledByName: 'ada Silva',
    });
    expect((await inbox('pat'))[0]?.data).toMatchObject({
      audience: 'receiver',
      cancelledByName: 'ada Silva',
    });
    expect(await inbox('ada')).toEqual([]);
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.cancelled' },
    ]);
  });

  it('cancelled by the job because the Owner who asked no longer is: that Owner is emailed', async () => {
    await due('pat');
    await reassignByHand('ada');

    await runTimedWork();
    await drain();

    expect((await inbox('olga'))[0]).toMatchObject({
      kind: 'ownership_transfer_cancelled',
      data: { audience: 'requester', cancelReason: 'owner_changed' },
    });
    expect((await inbox('olga'))[0]?.data).not.toHaveProperty(
      'cancelledByName',
    );
    expect((await inbox('pat'))[0]).toMatchObject({
      kind: 'ownership_transfer_cancelled',
      data: { audience: 'receiver', cancelReason: 'owner_changed' },
    });
    expect(await inbox('ada')).toEqual([]);
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.cancelled' },
    ]);
  });

  it.each([
    [
      'its caller ends the membership',
      async () => {
        await new DrizzleUnitOfWork({ db }).run(async (tx) => {
          await transferManager.cancelForDepartedReceiver({
            churchId: ChurchId.from(CHURCH),
            userId: UserId.from('pat'),
            tx,
          });
        });
        await db.delete(member).where(eq(member.id, memberId('pat')));
      },
    ],
    [
      'the job finds them gone',
      async () => {
        await db.delete(member).where(eq(member.id, memberId('pat')));
        await runTimedWork();
      },
    ],
  ])('cancelled because the receiver left (%s): the Owner is told the same way', async (_how, leave) => {
    await due('pat');

    await leave();
    await drain();

    expect((await inbox('olga'))[0]).toEqual({
      kind: 'ownership_transfer_cancelled',
      category: 'church',
      data: expect.objectContaining({
        audience: 'requester',
        cancelReason: 'receiver_left',
        receiverMemberId: null,
      }),
    });
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.cancelled' },
    ]);
  });
});

describe('queued in the same transaction as the change', () => {
  afterEach(async () => {
    await db.execute(
      sql`DROP FUNCTION IF EXISTS test_fail_transfer_write() CASCADE`,
    );
  });

  /** Makes the database refuse a write of this table whose row matches `when`. */
  async function refuse(table: string, when: string) {
    await db.execute(
      sql.raw(`
        CREATE OR REPLACE FUNCTION test_fail_transfer_write() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'write refused'; END; $$ LANGUAGE plpgsql;
        CREATE OR REPLACE TRIGGER test_fail_transfer_write BEFORE INSERT ON ${table}
        FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION test_fail_transfer_write()`),
    );
  }

  it('queues nothing when the completion rolls back, and one set when it is tried again', async () => {
    await due('pat');
    await refuse(
      'identity_audit',
      "NEW.action::text = 'ownership_transfer_completed'",
    );

    await runTimedWork();

    expect(await queued()).toEqual(setOf('started'));
    await db.execute(
      sql`DROP FUNCTION IF EXISTS test_fail_transfer_write() CASCADE`,
    );
    setTestClock({ instant: after(DAY_MS + 2 * 60 * 1000) });
    await runTimedWork();

    expect(await queued()).toEqual(
      [...setOf('started'), ...setOf('completed')].toSorted(),
    );
  });

  it('rolls the completion back when its queue write fails', async () => {
    await due('pat');
    await refuse(
      'outbox_message',
      "NEW.payload->>'kind' = 'ownership_transfer_completed_email'",
    );

    await runTimedWork();

    expect(await queued()).toEqual(setOf('started'));
    const [transfer] = await db.select().from(ownershipTransfer);
    expect(transfer?.completedAt).toBeNull();
    const owners = await db
      .select({ userId: accessGrant.userId })
      .from(accessGrant)
      .where(
        and(
          eq(accessGrant.churchId, CHURCH),
          eq(accessGrant.role, 'owner'),
          isNull(accessGrant.ministryId),
        ),
      );
    expect(owners).toEqual([{ userId: 'olga' }]);
  });

  it('rolls a start back when its queue write fails', async () => {
    await refuse(
      'outbox_message',
      "NEW.payload->>'kind' = 'ownership_transfer_started_email'",
    );

    expect((await start('pat')).statusCode).toBe(500);

    expect(await db.select().from(ownershipTransfer)).toEqual([]);
    expect(await queued()).toEqual([]);
  });

  it('sends one set when two runs of the job meet', async () => {
    await due('pat');

    await raceOnChurchLock({ churchId: CHURCH, racers: [runJob, runJob] });
    await drain();

    expect(await queued()).toEqual(
      [...setOf('started'), ...setOf('completed')].toSorted(),
    );
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.completed' },
    ]);
  });

  it('queues nothing in a run that fails because the receiver accepted an admin invitation first, and one set in the next', async () => {
    const invitationId = ChurchInvitationId.from('notices-race-8');
    const redemption = new DrizzleRedemptionRepository({
      db,
      volunteerRepository: {} as never,
    });
    // Written directly: the app refuses such an invitation to a member.
    await db.insert(invitation).values({
      id: invitationId,
      organizationId: CHURCH,
      email: emailOf('pat'),
      inviterId: 'olga',
      offeredAccessRole: 'admin',
      status: 'accepted',
      expiresAt: toDate({ instant: after(7 * DAY_MS) }),
    });
    await due('pat');
    const watcher = await connect();
    let running: Promise<unknown> = Promise.resolve();
    try {
      // Uncommitted, the grant is invisible to the job, which waits for it.
      await new DrizzleUnitOfWork({ db }).run(async (tx) => {
        await redemption.recordChurchInvitationAcceptance({
          churchId: ChurchId.from(CHURCH),
          churchInvitationId: invitationId,
          userId: UserId.from('pat'),
          acceptedAt: toDate({ instant: after(DAY_MS) }),
          tx,
        });
        running = runJob().catch((error: unknown) => error);
        await waitForWaiters({
          holder: watcher,
          count: 1,
          query: 'insert into "access_grant"',
        });
      });
      expect(await running).toMatchObject({
        cause: { constraint: 'access_grant_owner_or_admin_idx' },
      });
    } finally {
      await watcher.end();
    }
    expect(await queued()).toEqual(setOf('started'));

    await runJob();
    await drain();

    expect(await queued()).toEqual(
      [...setOf('started'), ...setOf('completed')].toSorted(),
    );
    expect(emails()).toEqual([
      { to: [emailOf('olga')], kind: 'ownership-transfer.completed' },
    ]);
  });
});

describe('the Igreja category', () => {
  it('lists these three kinds and nothing else, and a Ministry filter never shows them', async () => {
    const { id: ministryId } = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    await db.insert(notification).values({
      userId: 'olga',
      churchId: CHURCH,
      kind: 'ministry_removed',
      data: {
        membershipId: '5b000000-0000-4000-8000-000000000001',
        ministryId,
        ministryName: 'Louvor',
        actorName: 'ada Silva',
      },
      ministryIds: [ministryId],
      sourceOutboxId: '5b000000-0000-4000-8000-000000000002',
      createdAt: toDate({ instant: after(-HOUR_MS) }),
    });
    const id = await due('pat');
    await cancel({ target: 'pat', id });
    const again = await startPending('pat');
    setTestClock({ instant: after(2 * DAY_MS) });
    await runTimedWork();
    await drain();

    expect(await kindsIn('olga', '?category=church')).toEqual([
      'ownership_transfer_completed',
      'ownership_transfer_started',
      'ownership_transfer_cancelled',
      'ownership_transfer_started',
    ]);
    expect(await kindsIn('olga', '?category=ministries')).toEqual([
      'ministry_removed',
    ]);
    expect(await kindsIn('olga', `?ministryId=${ministryId}`)).toEqual([
      'ministry_removed',
    ]);
    expect(id).not.toBe(again);
  });
});
