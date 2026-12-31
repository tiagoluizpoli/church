import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import { notification, outboxMessage, user } from '@church/db';
import {
  addMilliseconds,
  parseCalendarDay,
  parseInstant,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { CoreNotificationKinds } from '@/modules/core/application/core-notification-kinds';
import { DbChurchIdentitySnapshotter } from '@/modules/core/application/db-church-identity-snapshotter';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildChurchInvitation } from '@/seeds/builders/invitation';
import {
  buildMinistry,
  buildMinistryInvitation,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

/**
 * Ticket 5 of spec #1545: once Maria deletes her account, nothing sent or
 * waiting for someone else carries her name or her words, and the leaders
 * of a Ministry where a Shift reopened are told, without her name.
 */

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const CHURCH = '00000000-0000-4000-8000-0000000000c5';
const DELETED = 'Conta excluída';
const MARIA = 'Maria Quintela';
const WORDS = 'Obrigada por tudo, Ana';

let server: AccountDeletionApp;

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  volunteers.clear();
  setTestClock({ instant: NOW });
  server.emailSender.sent.length = 0;
  server.emailSender.delivered.length = 0;
  await truncateAll();
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja Alfa',
    slug: 'igreja-alfa',
    timezone: 'UTC',
  });
  // Built as an admin, the Church's first one is its Owner.
  await member({ name: 'Olga Prado', accessLevel: 'admin' });
});

interface MemberInput {
  name: string;
  accessLevel?: 'admin' | 'member';
}

async function member({ name, accessLevel = 'member' }: MemberInput) {
  const id = randomUUID();
  await buildUser({ db, id, name, email: `${id}@notices.test` });
  await buildChurchMembership({
    db,
    churchId: CHURCH,
    userId: id,
    accessLevel,
  });
  return id;
}

/** Maria, who can sign in and delete her account. */
async function maria() {
  const id = randomUUID();
  const email = 'maria.quintela@deletion.test';
  await seedAccount({ id, name: MARIA, email });
  await buildChurchMembership({
    db,
    churchId: CHURCH,
    userId: id,
    accessLevel: 'member',
  });
  const cookie = await signIn({ app: server.app, email });
  return { id, cookie };
}

/** Church code's own enqueue, as the Ministry membership manager calls it. */
const notifications = new ChurchNotifications({
  outboxRepository: new DrizzleOutboxRepository({ db }),
  churchIdentity: new DbChurchIdentitySnapshotter({
    churchRepository: new DrizzleChurchRepository({ db }),
    objectStorage: new InMemoryObjectStorage(),
  }),
  schemas: coreNotificationRequestDataSchemas,
  namedFields: notificationNamedFields,
});

interface RemovalInput {
  ministryId: string;
  membershipId: string;
  to: string;
  actorId: string;
}

/** Maria removed someone from a Ministry, with a word of her own. */
async function queueRemoval({
  ministryId,
  membershipId,
  to,
  actorId,
}: RemovalInput) {
  await new DrizzleUnitOfWork({ db }).run((tx) =>
    notifications.enqueue({
      tx,
      kind: 'ministry_removed',
      to: [{ userId: UserId.from(to), churchId: ChurchId.from(CHURCH) }],
      data: { membershipId, ministryId, actorId, message: WORDS },
      named: { actor: UserId.from(actorId) },
    }),
  );
}

/** Delivers everything queued, outside every change's transaction. */
async function drain() {
  const result = await server.root.outboxDrainer.drainOnce({ limit: 50 });
  expect(result.failed).toBe(0);
  return result;
}

const outboxRows = () =>
  db.select().from(outboxMessage).orderBy(asc(outboxMessage.createdAt));

describe('a notice to someone else that names her', () => {
  it('that failed and was emptied (#2076) lets her delete her account, and stays as it is', async () => {
    const { id: mariaId, cookie } = await maria();
    const to = await member({ name: 'Ana Lima' });
    await queueRemoval({
      ministryId: randomUUID(),
      membershipId: randomUUID(),
      to,
      actorId: mariaId,
    });
    // An invitation's email names her through the invitation she sent.
    const ministry = await buildMinistry({ db, churchId: CHURCH, name: 'Som' });
    const churchInvitationId = randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
    await buildChurchInvitation({
      db,
      id: churchInvitationId,
      churchId: CHURCH,
      email: 'rita@offer.test',
      accessLevel: 'member',
      inviterId: mariaId,
      createdAt: toDate({ instant: NOW }),
      expiresAt,
    });
    const invited = await buildMinistryInvitation({
      db,
      churchId: CHURCH,
      ministryId: ministry.id,
      churchInvitationId,
      inviterId: mariaId,
      expiresAt,
      createdAt: toDate({ instant: NOW }),
    });
    const subject = { ministryInvitationId: invited.id, churchInvitationId };
    await db.insert(outboxMessage).values({
      churchId: CHURCH,
      kind: 'invitation.chained',
      payload: { ...subject, churchLogoUrl: null, churchAccent: null },
      emailRequest: { payload: { inviterName: MARIA } },
      correlationId: randomUUID(),
      scheduledFor: toDate({ instant: NOW }),
      createdAt: new Date(Date.now() + 60_000),
    });
    await db.update(outboxMessage).set({
      status: 'failed',
      claimedAt: toDate({ instant: NOW }),
      lastError: `email: ${WORDS}`,
    });
    const at = addMilliseconds({ instant: NOW, milliseconds: 1 });
    await new DrizzleOutboxRepository({ db }).emptyFailedBefore({
      triedBefore: toDate({ instant: at }),
      limit: 10,
      at,
    });
    const emptied = await outboxRows();
    expect(emptied.map(({ payload }) => payload)).toEqual([
      {
        kind: 'ministry_removed',
        to: { userId: to, churchId: CHURCH },
        emptiedAt: at,
      },
      { ...subject, emptiedAt: at },
    ]);
    expect(JSON.stringify(emptied)).not.toContain(mariaId);
    expect(JSON.stringify(emptied)).not.toContain(MARIA);

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    const anyTime = { updatedAt: expect.any(Date) };
    expect(await outboxRows()).toEqual(
      emptied.map((row) => ({ ...row, ...anyTime })),
    );
  });

  it('reads "Conta excluída" without her words: sent, stored and waiting alike', async () => {
    const { id: mariaId, cookie } = await maria();
    const anaId = await member({ name: 'Ana Ribeiro' });
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    const { id: volunteerId } = await buildVolunteer({
      db,
      churchId: CHURCH,
      userId: anaId,
    });
    const membership = await buildMinistryMembership({
      db,
      churchId: CHURCH,
      ministryId: ministry.id,
      volunteerId,
      ministryAccessLevel: 'volunteer',
      roleIds: [],
    });
    const removal = {
      ministryId: ministry.id,
      membershipId: membership.id,
      to: anaId,
      actorId: mariaId,
    };
    await queueRemoval(removal);
    await drain();
    // A second one whose email was prepared but not delivered, and a third not yet sent.
    await queueRemoval(removal);
    await queueRemoval(removal);
    const [sent, waiting, unsent] = await outboxRows();
    if (!sent || !waiting || !unsent) throw new Error('three messages queued');
    await db
      .update(outboxMessage)
      .set({
        emailRequest: sent.emailRequest,
        emailIdempotencyKey: `outbox-message/${waiting.id}`,
        emailFirstAttemptAt: sent.emailFirstAttemptAt,
      })
      .where(eq(outboxMessage.id, waiting.id));
    expect(sent.status).toBe('sent');
    expect(JSON.stringify(sent.emailRequest)).toContain(MARIA);
    for (const row of [sent, waiting, unsent]) {
      expect(row.namedPeople).toEqual([
        expect.objectContaining({ userId: mariaId }),
      ]);
    }
    const delivered = server.emailSender.delivered.length;

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    const cleaned = await outboxRows();
    const inbox = await db
      .select()
      .from(notification)
      .where(eq(notification.userId, anaId));
    for (const text of [JSON.stringify(cleaned), JSON.stringify(inbox)]) {
      expect(text).not.toContain(MARIA);
      expect(text).not.toContain(WORDS);
      expect(text).not.toContain(mariaId);
    }
    expect(inbox).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ actorName: DELETED }),
        namedPeople: [],
      }),
    ]);
    const [stored, prepared] = cleaned;
    expect(stored).toMatchObject({
      status: 'sent',
      payload: { facts: { actorName: DELETED }, data: { actorId: null } },
      emailIdempotencyKey: sent.emailIdempotencyKey,
      emailRequest: { payload: { actorName: DELETED } },
    });
    expect(JSON.stringify(stored?.emailRequest)).toContain(DELETED);
    expect(prepared).toMatchObject({
      status: 'pending',
      emailIdempotencyKey: `outbox-message/${waiting.id}`,
      emailRequest: { payload: { actorName: DELETED } },
    });

    await drain();

    const later = server.emailSender.delivered
      .slice(delivered)
      .filter(({ payload }) => payload.kind === 'ministry.removed');
    expect(later).toHaveLength(2);
    expect(JSON.stringify(later)).not.toContain(MARIA);
    expect(JSON.stringify(later)).not.toContain(WORDS);
    expect(later.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({ actorName: DELETED }),
      expect.objectContaining({ actorName: DELETED }),
    ]);
    const told = await db
      .select({ data: notification.data })
      .from(notification)
      .where(eq(notification.userId, anaId));
    expect(told).toHaveLength(3);
    expect(JSON.stringify(told)).not.toContain(MARIA);
  });
});

describe('a worker was sending a notice naming her (R10)', () => {
  let restore = () => true;
  afterEach(() => {
    restore();
  });

  /** Opens when `open` is called: a worker paused mid-send. */
  function gate() {
    let open = () => {};
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { open, opened };
  }

  /**
   * Each drainer's read of the notice's facts, in claim order: `before`
   * reads them before pausing (what it holds is stale once she is deleted),
   * `after` pauses first and then reads.
   */
  function pauseFactReads(reads: { when: 'before' | 'after' }[]) {
    const original = Reflect.get(
      CoreNotificationKinds.prototype,
      'loadMinistryRemovedFacts',
    ) as (this: CoreNotificationKinds, input: unknown) => Promise<unknown>;
    const steps = reads.map((read) => ({
      ...read,
      reached: gate(),
      go: gate(),
    }));
    let call = 0;
    // A private method: the kind's handlers call it on the prototype's instance.
    Reflect.set(
      CoreNotificationKinds.prototype,
      'loadMinistryRemovedFacts',
      async function (this: CoreNotificationKinds, input: unknown) {
        const step = steps[call++];
        if (!step) return original.call(this, input);
        if (step.when === 'before') {
          const facts = await original.call(this, input);
          step.reached.open();
          await step.go.opened;
          return facts;
        }
        step.reached.open();
        await step.go.opened;
        return original.call(this, input);
      },
    );
    restore = () =>
      Reflect.set(
        CoreNotificationKinds.prototype,
        'loadMinistryRemovedFacts',
        original,
      );
    return steps;
  }

  async function removalOfAna() {
    const { id: mariaId, cookie } = await maria();
    const anaId = await member({ name: 'Ana Ribeiro' });
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    await queueRemoval({
      ministryId: ministry.id,
      membershipId: randomUUID(),
      to: anaId,
      actorId: mariaId,
    });
    return { mariaId, anaId, cookie };
  }

  /** Past the hand-back's wait, so the cleaned notice is due again. */
  const afterHandBack = () =>
    setTestClock({
      instant: addMilliseconds({
        instant: NOW,
        milliseconds: appConfig.outbox.processingLeaseMs + 60_000,
      }),
    });

  const inboxOf = (userId: string) =>
    db.select().from(notification).where(eq(notification.userId, userId));

  it('sends the cleaned notice when the worker finds her gone after the hand-back', async () => {
    const { anaId, cookie } = await removalOfAna();
    const [first] = pauseFactReads([{ when: 'after' }]);
    if (!first) throw new Error('one paused read');
    const sending = server.root.outboxDrainer.drainOnce({ limit: 50 });
    await first.reached.opened;

    const response = await requestDeletion({ app: server.app, cookie });
    expect(response.statusCode, response.body).toBe(200);
    first.go.open();
    await sending;

    const [handedBack] = await outboxRows();
    expect(handedBack?.status).toBe('pending');
    afterHandBack();
    await drain();
    const inbox = await inboxOf(anaId);
    expect(inbox).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ actorName: DELETED }),
      }),
    ]);
    expect(JSON.stringify(inbox)).not.toContain(MARIA);
    expect((await outboxRows())[0]?.status).toBe('sent');
  });

  it('refuses what a worker read before, once another worker reclaimed the notice', async () => {
    const { mariaId, anaId, cookie } = await removalOfAna();
    const [first, second] = pauseFactReads([
      { when: 'before' },
      { when: 'after' },
    ]);
    if (!first || !second) throw new Error('two paused reads');
    const stale = server.root.outboxDrainer.drainOnce({ limit: 50 });
    await first.reached.opened;
    const response = await requestDeletion({ app: server.app, cookie });
    expect(response.statusCode, response.body).toBe(200);
    afterHandBack();
    const reclaiming = server.root.outboxDrainer.drainOnce({ limit: 50 });
    await second.reached.opened;

    first.go.open();
    await stale;
    second.go.open();
    expect(await reclaiming).toEqual({ claimed: 1, sent: 1, failed: 0 });

    const inbox = await inboxOf(anaId);
    const rows = await outboxRows();
    for (const text of [JSON.stringify(rows), JSON.stringify(inbox)]) {
      expect(text).not.toContain(MARIA);
      expect(text).not.toContain(WORDS);
      expect(text).not.toContain(mariaId);
    }
    expect(inbox).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ actorName: DELETED }),
      }),
    ]);
    expect(rows[0]?.status).toBe('sent');
  });
});

describe('a Church offer whose Ministries she and others invited to (W2)', () => {
  /**
   * One prepared Church offer email lists each Ministry's inviter: Maria for
   * Louvor, another Maria Quintela for Mídia. Sent, so it is stored, unless
   * `queuedOnly`.
   */
  async function offerEmail({ queuedOnly = false } = {}) {
    const { id: mariaId, cookie } = await maria();
    const namesake = await member({ name: MARIA });
    const churchInvitationId = randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
    await buildChurchInvitation({
      db,
      id: churchInvitationId,
      churchId: CHURCH,
      email: 'rita@offer.test',
      accessLevel: 'admin',
      inviterId: mariaId,
      createdAt: toDate({ instant: NOW }),
      expiresAt,
    });
    for (const [name, inviterId, minute] of [
      ['Louvor', mariaId, '01'],
      ['Mídia', namesake, '02'],
    ] as const) {
      const ministry = await buildMinistry({ db, churchId: CHURCH, name });
      await buildMinistryInvitation({
        db,
        churchId: CHURCH,
        ministryId: ministry.id,
        churchInvitationId,
        inviterId,
        expiresAt,
        createdAt: new Date(`2026-11-15T11:${minute}:00Z`),
      });
    }
    await db.insert(outboxMessage).values({
      churchId: CHURCH,
      kind: 'invitation.church-bootstrap',
      payload: {
        churchInvitationId,
        churchLogoUrl: null,
        churchAccent: null,
        churchLocality: null,
      },
      correlationId: randomUUID(),
      scheduledFor: toDate({ instant: NOW }),
    });
    const offers = async () => {
      const [row] = await db
        .select({ emailRequest: outboxMessage.emailRequest })
        .from(outboxMessage)
        .where(eq(outboxMessage.kind, 'invitation.church-bootstrap'));
      return (
        row?.emailRequest as {
          payload: { ministryOffers: { ministryName: string }[] };
        }
      ).payload.ministryOffers.map(({ ministryName, ...rest }) => ({
        ministryName,
        inviterName: (rest as { inviterName: string | null }).inviterName,
      }));
    };
    if (queuedOnly) return { mariaId, cookie, offers };
    await drain();
    expect(await offers()).toEqual([
      { ministryName: 'Louvor', inviterName: MARIA },
      { ministryName: 'Mídia', inviterName: MARIA },
    ]);
    return { mariaId, cookie, offers };
  }

  it('clears only her entry, not a namesake’s', async () => {
    const { cookie, offers } = await offerEmail();

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(await offers()).toEqual([
      { ministryName: 'Louvor', inviterName: DELETED },
      { ministryName: 'Mídia', inviterName: MARIA },
    ]);
  });

  it('hands back an offer a worker read before she was deleted, then sends it cleaned', async () => {
    const { mariaId, cookie, offers } = await offerEmail({ queuedOnly: true });
    const original = Reflect.get(
      CoreNotificationKinds.prototype,
      'loadPendingInvitation',
    ) as (this: CoreNotificationKinds, input: unknown) => Promise<unknown>;
    let reached = () => {};
    const bothRead = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let go = () => {};
    const released = new Promise<void>((resolve) => {
      go = resolve;
    });
    let reads = 0;
    // Each Ministry half is read, then the worker waits: what it holds is stale once she is deleted.
    Reflect.set(
      CoreNotificationKinds.prototype,
      'loadPendingInvitation',
      async function (this: CoreNotificationKinds, input: unknown) {
        const half = await original.call(this, input);
        reads += 1;
        if (reads === 2) reached();
        await released;
        return half;
      },
    );
    try {
      const sending = server.root.outboxDrainer.drainOnce({ limit: 50 });
      await bothRead;
      const response = await requestDeletion({ app: server.app, cookie });
      expect(response.statusCode, response.body).toBe(200);
      go();
      await sending;
    } finally {
      Reflect.set(
        CoreNotificationKinds.prototype,
        'loadPendingInvitation',
        original,
      );
    }

    const [handedBack] = await outboxRows();
    expect(handedBack?.status).toBe('pending');
    expect(JSON.stringify(handedBack)).not.toContain(mariaId);
    setTestClock({
      instant: addMilliseconds({
        instant: NOW,
        milliseconds: appConfig.outbox.processingLeaseMs + 60_000,
      }),
    });
    await drain();
    // Prepared again after the deletion: her half reads a sender who is gone.
    expect(await offers()).toEqual([
      { ministryName: 'Louvor', inviterName: null },
      { ministryName: 'Mídia', inviterName: MARIA },
    ]);
    const [sent] = await outboxRows();
    expect(sent?.status).toBe('sent');
    expect(JSON.stringify(sent)).not.toContain(mariaId);
  });

  it('clears her entry under the name she had when it was prepared', async () => {
    const { mariaId, cookie, offers } = await offerEmail();
    await db
      .update(user)
      .set({ name: 'Maria Q. Souza' })
      .where(eq(user.id, mariaId));

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(await offers()).toEqual([
      { ministryName: 'Louvor', inviterName: DELETED },
      { ministryName: 'Mídia', inviterName: MARIA },
    ]);
  });
});

interface ServesInput {
  userId: string;
  ministryId: string;
  level: 'leader' | 'volunteer';
}

/** Each person's one Volunteer profile in the Church. */
const volunteers = new Map<string, string>();

async function volunteerOf(userId: string): Promise<string> {
  const known = volunteers.get(userId);
  if (known) return known;
  const { id } = await buildVolunteer({ db, churchId: CHURCH, userId });
  volunteers.set(userId, id);
  return id;
}

async function serves({ userId, ministryId, level }: ServesInput) {
  const volunteerId = await volunteerOf(userId);
  const role = await buildRole({
    db,
    churchId: CHURCH,
    ministryId,
    name: `Voz ${volunteerId.slice(0, 4)}`,
  });
  await buildMinistryMembership({
    db,
    churchId: CHURCH,
    ministryId,
    volunteerId,
    ministryAccessLevel: level,
    roleIds: [role.id],
  });
  return { volunteerId, roleId: role.id };
}

interface BookInput {
  ministryId: string;
  volunteerId: string;
  roleId: string;
}

/** A published Shift tomorrow, booked to this Volunteer. */
async function book({ ministryId, volunteerId, roleId }: BookInput) {
  const inMinistry = { db, churchId: CHURCH, ministryId };
  const cycle = await buildCycle({
    db,
    churchId: CHURCH,
    name: `Novembro ${ministryId.slice(0, 4)}`,
    startDate: parseCalendarDay({ value: '2026-11-01' }),
    endDate: parseCalendarDay({ value: '2026-11-30' }),
    state: 'open',
  });
  const start = parseInstant({ value: '2026-11-16T10:00:00Z' });
  const end = parseInstant({ value: '2026-11-16T12:00:00Z' });
  const event = await buildEvent({
    db,
    churchId: CHURCH,
    cycleId: cycle.id,
    title: 'Culto',
    start,
    end,
    status: 'scheduled',
  });
  const participation = await buildMinistryParticipation({
    ...inMinistry,
    eventId: event.id,
    state: 'published',
    eventTimeBlockIds: [],
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH,
    eventId: event.id,
    start,
    end,
  });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const shift = await buildShift({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    eventTimeBlockId: block.id,
    start,
    end,
  });
  const requirement = await buildShiftRequirement({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    shiftId: shift.id,
    roleId,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  await buildAssignment({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    shiftId: shift.id,
    volunteerId,
    roleId,
    shiftRequirementId: requirement.id,
    status: 'pending',
  });
}

// A type, not an interface: db.execute rows must be a Record.
type DigestRow = {
  kind: string;
  to: string;
  ministryId: string;
  data: Record<string, unknown>;
};

async function digests(): Promise<DigestRow[]> {
  const { rows } = await db.execute<DigestRow>(sql`
    select payload ->> 'kind' as kind, payload -> 'to' ->> 'userId' as "to",
      payload -> 'data' ->> 'ministryId' as "ministryId", payload -> 'data' as data
    from ${outboxMessage}
    where payload ->> 'kind' like 'transfer_%'
    order by payload ->> 'kind', payload -> 'to' ->> 'userId'`);
  return rows;
}

describe('who is told of the deletion', () => {
  it('tells the leaders where a Shift reopened and the Admins where she was the last leader, naming nobody', async () => {
    const ownerId = (
      await db.execute<{ id: string }>(
        sql`select user_id as id from member where organization_id = ${CHURCH}`,
      )
    ).rows[0]?.id;
    const { id: mariaId, cookie } = await maria();
    const leoId = await member({ name: 'Leo Barros' });
    const liaId = await member({ name: 'Lia Souza' });
    const louvor = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    const som = await buildMinistry({ db, churchId: CHURCH, name: 'Som' });
    const midia = await buildMinistry({ db, churchId: CHURCH, name: 'Mídia' });
    await serves({ userId: leoId, ministryId: louvor.id, level: 'leader' });
    await serves({ userId: liaId, ministryId: midia.id, level: 'leader' });
    const inLouvor = await serves({
      userId: mariaId,
      ministryId: louvor.id,
      level: 'volunteer',
    });
    await book({ ministryId: louvor.id, ...inLouvor });
    await serves({ userId: mariaId, ministryId: som.id, level: 'leader' });
    // Nothing of hers reopens in Mídia: unlike a transfer, its leader is not told.
    await serves({ userId: mariaId, ministryId: midia.id, level: 'volunteer' });

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(await digests()).toEqual([
      {
        kind: 'transfer_leaderless_ministry',
        to: ownerId,
        ministryId: som.id,
        data: expect.objectContaining({
          accountDeleted: true,
          volunteerId: null,
          withdrawnAssignments: [],
        }),
      },
      {
        kind: 'transfer_ministry_digest',
        to: leoId,
        ministryId: louvor.id,
        data: expect.objectContaining({
          accountDeleted: true,
          volunteerId: null,
          withdrawnAssignments: [
            expect.objectContaining({ eventTitle: 'Culto' }),
          ],
        }),
      },
    ]);

    await drain();

    const told = server.emailSender.delivered.filter(({ payload }) =>
      payload.kind.startsWith('transfer.'),
    );
    expect(told.map(({ request }) => request.subject).sort()).toEqual([
      'Uma conta foi excluída no ministério Louvor',
      'Uma conta foi excluída no ministério Som',
    ]);
    expect(JSON.stringify(told)).not.toContain(MARIA);
    expect(JSON.stringify(told)).toContain('estes turnos ficaram abertos');
  });

  it('tells the Admins once where she was the last leader, after she came back to the Church', async () => {
    const ownerId = (
      await db.execute<{ id: string }>(
        sql`select user_id as id from member where organization_id = ${CHURCH}`,
      )
    ).rows[0]?.id;
    const { id: mariaId, cookie } = await maria();
    // Alfa to another Church and back: her first profile here is retired.
    await buildVolunteer({
      db,
      churchId: CHURCH,
      userId: mariaId,
      leftAt: parseInstant({ value: '2026-09-01T12:00:00Z' }),
    });
    const som = await buildMinistry({ db, churchId: CHURCH, name: 'Som' });
    await serves({ userId: mariaId, ministryId: som.id, level: 'leader' });

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(await digests()).toEqual([
      {
        kind: 'transfer_leaderless_ministry',
        to: ownerId,
        ministryId: som.id,
        data: expect.objectContaining({ withdrawnAssignments: [] }),
      },
    ]);
  });

  it('sends a transfer notice still waiting for her with "Conta excluída"', async () => {
    const { id: mariaId, cookie } = await maria();
    const leoId = await member({ name: 'Leo Barros' });
    const louvor = await buildMinistry({
      db,
      churchId: CHURCH,
      name: 'Louvor',
    });
    await serves({ userId: leoId, ministryId: louvor.id, level: 'leader' });
    const { volunteerId } = await serves({
      userId: mariaId,
      ministryId: louvor.id,
      level: 'volunteer',
    });
    // As a transfer out of this Church queues it, before it is sent.
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'transfer_ministry_digest',
        to: [{ userId: UserId.from(leoId), churchId: ChurchId.from(CHURCH) }],
        data: {
          ministryId: MinistryId.from(louvor.id),
          volunteerId: VolunteerId.from(volunteerId),
          transferCorrelationId: randomUUID(),
        },
        named: { mover: UserId.from(mariaId) },
      }),
    );

    const response = await requestDeletion({ app: server.app, cookie });
    expect(response.statusCode, response.body).toBe(200);
    await drain();

    const told = server.emailSender.delivered.filter(
      ({ payload }) => payload.kind === 'transfer.ministry-digest',
    );
    expect(told.map(({ request }) => request.subject)).toEqual([
      `${DELETED} saiu do ministério Louvor`,
    ]);
    expect(JSON.stringify(told)).not.toContain(MARIA);
    expect(appConfig.defaultLocale).toBe('pt-BR');
  });
});
