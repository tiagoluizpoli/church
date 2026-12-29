import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  invitation as churchInvitation,
  ministryInvitation,
  notification,
  outboxMessage,
} from '@church/db';
import { OutboxDrainer, PruneSentOutboxJob } from '@lunalabs/notifications';
import {
  addMilliseconds,
  type Instant,
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { emailTemplates } from '@/main/di/email-templates';
import { DrizzleGraceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-grace.repository';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleAccountDeletionRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-deletion.repository';
import { DrizzleInvitationListRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-list.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { OtelTracing } from '@/shared/infrastructure/services/otel-tracing';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { adminAccess } from '@/tests/test-support/list-access';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';

/** A failed outbox row past its retention holds nobody's address or text (#2076). */

const AT = '2026-11-02T12:00:00.000Z' as Instant;
const { failedRetentionMs } = appConfig.outbox;
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (ms: number) =>
  toDate({ instant: addMilliseconds({ instant: AT, milliseconds: -ms }) });
const JUST_OVER = ago(failedRetentionMs + 1);
const JUST_UNDER = ago(failedRetentionMs - 1);

const harness = createMinistryInvitationTestHarness({ db: testDb });
const { unitOfWork } = harness;

let fixture: TwoChurchIdentityFixture;
let churchId: ChurchId;

beforeEach(async () => {
  setTestClock({ instant: AT });
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  churchId = ChurchId.from(fixture.churchA.id);
});

afterEach(() => {
  resetClock();
});

type OutboxRow = typeof outboxMessage.$inferSelect;
type NewRow = Partial<typeof outboxMessage.$inferInsert>;

const SECRET = 'rita@offer.test';
const NAME = 'Rita Prado';
const LINK = 'https://app.test/invitations/church/secret';

/** A row that failed for good, with everything a delivery can leave in it. */
async function failedRow(values: NewRow): Promise<OutboxRow> {
  const [row] = await testDb
    .insert(outboxMessage)
    .values({
      churchId,
      kind: 'notification',
      payload: {},
      status: 'failed',
      attempts: 5,
      scheduledFor: ago(60 * DAY_MS),
      createdAt: ago(60 * DAY_MS),
      updatedAt: JUST_OVER,
      claimedAt: JUST_OVER,
      claimToken: randomUUID(),
      correlationId: randomUUID(),
      lastError: `email: SMTP rejected recipients: ${SECRET}`,
      channelOutcomes: { email: 'failed', inbox: 'delivered' },
      emailRequest: {
        payload: { to: SECRET, name: NAME },
        request: { to: SECRET, subject: `Olá, ${NAME}`, html: LINK },
      },
      emailIdempotencyKey: 'outbox-message/planted',
      emailFirstAttemptAt: ago(60 * DAY_MS),
      emailDeliveryMode: 'resend',
      namedPeople: [
        { userId: fixture.adminA, names: ['actorName'], words: [], ids: [] },
      ],
      ...values,
    })
    .returning();
  if (!row) throw new Error('outbox insert failed');
  return row;
}

type RowId = Pick<OutboxRow, 'id'>;

const read = async ({ id }: RowId): Promise<OutboxRow> => {
  const [row] = await testDb
    .select()
    .from(outboxMessage)
    .where(eq(outboxMessage.id, id));
  if (!row) throw new Error(`Outbox row ${id} is gone`);
  return row;
};

const runJob = (failedBatchSize = appConfig.outbox.failedBatchSize) =>
  new PruneSentOutboxJob({
    outboxRepository: new DrizzleOutboxRepository({ db: testDb }),
    policy: { ...appConfig.outbox, failedBatchSize },
  }).run();

const IDS = {
  ministryInvitationId: randomUUID(),
  churchInvitationId: randomUUID(),
};
const IDENTITY = { churchLogoUrl: LINK, churchAccent: '#112233' };

/** Each outbox kind and channel: what it held, and what stays of it. */
const KINDS = [
  {
    name: 'a chained invitation',
    values: {
      kind: 'invitation.chained' as const,
      payload: { ...IDS, ...IDENTITY, churchLocality: 'Recife' },
      lastError: 'EMAIL_SEND_FAILED',
      channelOutcomes: null,
    },
    payload: IDS,
    lastError: 'EMAIL_SEND_FAILED',
  },
  {
    name: 'an admin offer',
    values: {
      kind: 'invitation.church-bootstrap' as const,
      payload: { churchInvitationId: IDS.churchInvitationId, ...IDENTITY },
      lastError: null,
      channelOutcomes: null,
    },
    payload: { churchInvitationId: IDS.churchInvitationId },
    lastError: null,
  },
  {
    name: 'a billing email',
    values: {
      kind: 'billing.transactional' as const,
      payload: {
        notice: 'payment-confirmed',
        to: SECRET,
        invoiceUrl: LINK,
        ...IDENTITY,
      },
      lastError: `Mail command failed: 550 5.1.1 <${SECRET}> unknown`,
      channelOutcomes: null,
    },
    payload: { notice: 'payment-confirmed' },
    lastError: 'Delivery failed (550 5.1.1)',
  },
  {
    name: 'a Notification whose email failed',
    values: {
      payload: {
        kind: 'ministry_removed',
        to: { userId: 'rita', churchId: 'c' },
        data: { message: `Tchau, ${NAME}`, actorId: 'x', ...IDENTITY },
        facts: { actorName: NAME, actionUrl: LINK },
      },
    },
    payload: {
      kind: 'ministry_removed',
      to: { userId: 'rita', churchId: 'c' },
    },
    lastError: 'email: Recipient refused',
  },
  {
    name: 'a Notification whose bell failed',
    values: {
      payload: {
        kind: 'module_turned_off',
        to: { userId: 'rita', churchId: 'c' },
        data: { module: 'scheduling', appliedAt: AT, who: NAME },
      },
      lastError: `inbox: Failed query: insert params: ${NAME}, ${SECRET}`,
      channelOutcomes: { email: 'delivered', inbox: 'failed' },
    },
    payload: {
      kind: 'module_turned_off',
      to: { userId: 'rita', churchId: 'c' },
      data: { module: 'scheduling', appliedAt: AT },
    },
    lastError: 'inbox: Delivery failed',
  },
];

describe('PruneSentOutboxJob — failed rows (#2076, integration)', () => {
  it.each(
    KINDS,
  )('empties $name just over 30 days after its last try, and keeps the rest of the row', async ({
    values,
    payload,
    lastError,
  }) => {
    const over = await failedRow(values);
    const under = await failedRow({ ...values, claimedAt: JUST_UNDER });

    await runJob();

    const emptied = await read(over);
    expect(emptied).toEqual({
      ...over,
      payload: { ...payload, emptiedAt: AT },
      lastError,
      emailRequest: null,
      namedPeople: [],
      updatedAt: expect.any(Date),
    });
    expect(JSON.stringify(emptied)).not.toMatch(/rita@|Rita|https:/);
    expect(await read(under)).toEqual(under);

    // A second run finds nothing left to do.
    await runJob();
    expect(await read(over)).toEqual(emptied);
  });

  it('counts from the last try; a row never claimed counts from its last change', async () => {
    const triedLately = await failedRow({ claimedAt: ago(DAY_MS) });
    const changedLately = await failedRow({
      claimedAt: null,
      updatedAt: JUST_UNDER,
    });
    const superseded = await failedRow({
      claimedAt: null,
      lastError: 'Superseded by the Church offer T1 after an admin upgrade',
    });

    await runJob();

    expect(await read(triedLately)).toEqual(triedLately);
    expect(await read(changedLately)).toEqual(changedLately);
    expect(await read(superseded)).toMatchObject({
      payload: { emptiedAt: AT },
      emailRequest: null,
      lastError: 'Superseded by the Church offer T1 after an admin upgrade',
    });
  });

  it("leaves a waiting, a being-sent and a sent row alone, and the bell's Notification", async () => {
    const waiting = await failedRow({ status: 'pending' });
    const beingSent = await failedRow({ status: 'processing' });
    const sent = await failedRow({
      status: 'sent',
      sentAt: ago(DAY_MS),
    });
    const failed = await failedRow({});
    const [bell] = await testDb
      .insert(notification)
      .values({
        userId: fixture.adminA,
        churchId,
        kind: 'ministry_removed',
        data: { actorName: NAME },
        sourceOutboxId: failed.id,
      })
      .returning();

    await runJob();

    for (const row of [waiting, beingSent, sent]) {
      expect(await read(row)).toEqual(row);
    }
    expect((await read(failed)).emailRequest).toBeNull();
    expect(await testDb.select().from(notification)).toEqual([bell]);
  });

  it('skips a row another transaction holds, and empties it on the next run', async () => {
    const held = await failedRow({});
    const free = await failedRow({});

    await testDb.transaction(async (tx) => {
      await tx
        .select({ id: outboxMessage.id })
        .from(outboxMessage)
        .where(eq(outboxMessage.id, held.id))
        .for('update');
      await runJob();
      expect((await read(free)).emailRequest).toBeNull();
      expect(await read(held)).toEqual(held);
    });

    await runJob();
    expect((await read(held)).emailRequest).toBeNull();
  });

  it('empties one batch a run', async () => {
    for (let row = 0; row < 3; row += 1) await failedRow({});
    const left = async () =>
      (await testDb.select().from(outboxMessage)).filter(
        ({ emailRequest }) => emailRequest !== null,
      ).length;

    await runJob(2);
    expect(await left()).toBe(1);
    await runJob(2);
    expect(await left()).toBe(0);
  });
});

/** Invites a newcomer and returns the invitation with its email's row. */
async function invite() {
  await harness.manager.mint({
    churchId,
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email: SECRET,
    ministryAccessLevel: 'volunteer',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
  const [half] = await testDb.select().from(ministryInvitation);
  const [row] = await testDb
    .select()
    .from(outboxMessage)
    .where(eq(outboxMessage.kind, 'invitation.chained'));
  if (!half || !row) throw new Error('Expected an invitation and its email');
  return { half, row };
}

/** Marks the row failed long ago and has the job empty it. */
async function failAndEmpty({ id }: RowId) {
  await testDb
    .update(outboxMessage)
    .set({ status: 'failed', claimedAt: JUST_OVER, lastError: SECRET })
    .where(eq(outboxMessage.id, id));
  await runJob();
  expect((await read({ id })).payload).toHaveProperty('emptiedAt');
}

describe('the readers of an emptied row (#2076, integration)', () => {
  it('is never sent again, put back to waiting or to being sent by hand', async () => {
    const { row } = await invite();
    const emailSender = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const drain = () =>
      new OutboxDrainer({
        outboxRepository: harness.outboxRepository,
        kinds: harness.buildKinds({ emailSender }),
        emailTransport: emailSender,
        notifier: harness.buildNotifier({ emailSender }),
        unitOfWork,
        policy: appConfig.outbox,
        errorReporter: { report: () => undefined },
        tracing: new OtelTracing(),
      }).drainOnce({ limit: 10 });
    // The other two outbox kinds: a Notification and a billing email.
    await failedRow({ payload: { kind: 'ministry_removed' } });
    await failedRow({
      kind: 'billing.transactional',
      payload: { notice: 'bill-issued', to: SECRET },
    });
    await failAndEmpty(row);

    // The invitation is still open, so its email could be written anew.
    for (const status of ['pending', 'processing'] as const) {
      await testDb.update(outboxMessage).set({ status, attempts: 0 });
      expect(await drain()).toEqual({ claimed: 0, sent: 0, failed: 0 });
    }
    expect(emailSender.sent).toEqual([]);
  });

  it('still shows the invitation as failed, and a resend writes a new email', async () => {
    const { half, row } = await invite();
    const shown = () =>
      new DrizzleInvitationListRepository({ db: testDb }).get({
        churchId,
        visibleTo: {
          access: adminAccess({ churchId }),
          permission: 'core:invitations.view',
        },
        kind: 'ministry',
        id: half.id,
        now: toDate({ instant: AT }),
      });
    const status = () =>
      harness.ministryInvitationRepository.findLatestStatusForMinistryInvitation(
        { churchId, ministryInvitationId: MinistryInvitationId.from(half.id) },
      );
    await testDb.update(outboxMessage).set({ status: 'failed' });
    const before = await shown();
    await failAndEmpty(row);

    expect(await shown()).toEqual(before);
    expect(JSON.stringify(before)).toContain('"state":"failed"');
    expect(await status()).toBe('failed');

    await harness.manager.resend({
      churchId,
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: MinistryInvitationId.from(half.id),
      callerId: UserId.from(fixture.adminA),
    });
    const rows = await testDb
      .select()
      .from(outboxMessage)
      .orderBy(asc(outboxMessage.createdAt));
    expect(rows).toHaveLength(2);
    expect(await status()).toBe('pending');
  });

  it("still answers the Grace Period's two questions", async () => {
    const billId = randomUUID();
    const to = { userId: fixture.adminA, churchId };
    await failedRow({
      payload: {
        kind: 'payment_attempt_failed',
        to,
        data: { billId, attemptedOn: '2026-09-10', totalCentavos: 100 },
      },
    });
    await failedRow({
      payload: {
        kind: 'module_turned_off',
        to,
        data: { module: 'scheduling', appliedAt: '2026-09-12T12:00:00.000Z' },
      },
    });
    const grace = new DrizzleGraceRepository({ db: testDb });
    const answers = () =>
      unitOfWork.run(async (tx) => {
        const attempt = (since: string) =>
          grace.hasFailedAttemptNoticeSince({
            churchId,
            billId,
            since: parseCalendarDay({ value: since }),
            tx,
          });
        const turnOff = (day: string) =>
          grace.hasTurnOffNoticeOn({
            churchId,
            day: parseCalendarDay({ value: day }),
            timeZone: 'America/Sao_Paulo',
            tx,
          });
        return [
          await attempt('2026-09-10'),
          await attempt('2026-09-11'),
          await turnOff('2026-09-12'),
          await turnOff('2026-09-13'),
        ];
      });
    const before = await answers();
    expect(before).toEqual([true, false, true, false]);

    await runJob();

    expect(await answers()).toEqual(before);
  });

  it("goes with a deleted Module's data, a deleted account and a deleted Church", async () => {
    const repository = new DrizzleAccountDeletionRepository({ db: testDb });
    const to = { userId: fixture.adminA, churchId };
    await failedRow({
      payload: { kind: 'schedule_published', to, data: { cycleName: NAME } },
    });
    const toPerson = await failedRow({
      payload: { kind: 'ministry_removed', to, data: { message: NAME } },
    });
    const { half, row: toAddress } = await invite();
    const ofChurch = await failedRow({
      kind: 'billing.transactional',
      payload: { notice: 'bill-issued', to: SECRET },
    });
    await failAndEmpty(toAddress);
    const ids = async () =>
      (await testDb.select({ id: outboxMessage.id }).from(outboxMessage))
        .map(({ id }) => id)
        .sort();

    const deleted = await unitOfWork.run((tx) =>
      harness.outboxRepository.deleteNotificationsOfKinds({
        scopeId: churchId,
        kinds: ['schedule_published'],
        tx,
      }),
    );
    expect(deleted.outboxMessages).toBe(1);
    expect(await ids()).toEqual(
      [toPerson.id, toAddress.id, ofChurch.id].sort(),
    );

    // The person the invitation went to has an account under its address.
    await testDb
      .update(churchInvitation)
      .set({ email: `${fixture.adminA}@fixture.test` })
      .where(eq(churchInvitation.id, half.churchInvitationId ?? ''));
    await unitOfWork.run((tx) =>
      repository.eraseSupportingShare({
        userId: UserId.from(fixture.adminA),
        tx,
      }),
    );
    expect(await ids()).toEqual([ofChurch.id]);

    await unitOfWork.run((tx) => repository.deleteChurch({ churchId, tx }));
    expect(await ids()).toEqual([]);
  });
});
