import { randomUUID } from 'node:crypto';
import {
  accessGrant,
  assignment,
  church,
  churchModule,
  identityAudit,
  member,
  ministryInvitation,
  outboxMessage,
  ownershipTransfer,
  swapRequest,
  user,
} from '@church/db';
import { env } from '@church/env/server';
import type { PutObjectInput } from '@lunalabs/file-storage';
import {
  addMilliseconds,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import sharp from 'sharp';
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
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { churchLogoPrefix } from '@/modules/core/domain/church-logo';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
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
import {
  connect,
  raceOnChurchLock,
  raceOnLock,
  waitForWaiters,
} from '@/tests/test-support/church-lock-holder';
import { churchesWithoutOneOwner } from '@/tests/test-support/churches-without-one-owner';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { multipartFile } from '@/tests/test-support/multipart';

/**
 * The races of spec #1545 (Testing Decisions): two real connections, one held
 * at the lock both take, each row in both orders. The racer named first goes
 * first. The Platform Operator's deletion of a Church whose only member is
 * its Owner (W8) has its own row.
 */

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const CHURCH_A = '00000000-0000-4000-8000-00000000000a';
const CHURCH_B = '00000000-0000-4000-8000-00000000000b';
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

type Reply = LightMyRequestResponse;

/** The in-memory store, whose next put can be held at its start. */
class PausableObjectStorage extends InMemoryObjectStorage {
  private held: { reached: () => void; release: Promise<void> } | null = null;

  /** Holds the next put before it stores; `reached` settles once it waits. */
  holdNextPut(): { reached: Promise<void>; release: () => void } {
    let reached = () => {};
    let release = () => {};
    const reachedPromise = new Promise<void>((resolve) => {
      reached = resolve;
    });
    this.held = {
      reached: () => reached(),
      release: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    return { reached: reachedPromise, release: () => release() };
  }

  override async put(input: PutObjectInput): Promise<void> {
    const held = this.held;
    this.held = null;
    if (held) {
      held.reached();
      await held.release;
    }
    await super.put(input);
  }
}

const objectStorage = new PausableObjectStorage();
let server: AccountDeletionApp;

beforeAll(async () => {
  server = await startAccountDeletionApp({ objectStorage });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  objectStorage.objects.clear();
  for (const [id, name, slug] of [
    [CHURCH_A, 'Igreja Alfa', 'igreja-alfa'],
    [CHURCH_B, 'Igreja Beta', 'igreja-beta'],
  ] as const) {
    await buildChurch({ db, id, name, slug, timezone: 'UTC' });
  }
});

afterEach(async () => {
  resetClock();
  // Done when 4: no race leaves a Church with an Admin and no Owner.
  expect(await churchesWithoutOneOwner()).toEqual([]);
});

interface PersonInput {
  name: string;
  churches?: readonly { churchId: string; accessLevel: 'admin' | 'member' }[];
}

interface SignedInPerson {
  id: string;
  email: string;
  cookie: string;
  /** Their Church Membership in the first Church asked for. */
  memberId: string;
}

/** A person who can sign in, a Church Member where asked; signed in once. */
async function signedInPerson({
  name,
  churches = [],
}: PersonInput): Promise<SignedInPerson> {
  const id = randomUUID();
  const email = `${id}@races.test`;
  await seedAccount({ id, name, email });
  const memberIds: string[] = [];
  for (const { churchId, accessLevel } of churches) {
    const memberId = randomUUID();
    memberIds.push(memberId);
    await buildChurchMembership({
      db,
      id: memberId,
      churchId,
      userId: id,
      accessLevel,
    });
  }
  const cookie = await signIn({ app: server.app, email });
  return { id, email, cookie, memberId: memberIds[0] ?? '' };
}

interface CallInput {
  as: SignedInPerson;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  url: string;
  payload?: Record<string, unknown>;
}

/** A request of theirs to the API, in their active Church. */
function call({ as, method, url, payload }: CallInput) {
  return server.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { cookie: as.cookie, origin: env.CORS_ORIGIN },
    ...(payload ? { payload } : {}),
  });
}

async function selectChurch(person: SignedInPerson, churchId: string) {
  const selected = await call({
    as: person,
    method: 'POST',
    url: '/active-church/select',
    payload: { churchId },
  });
  expect(selected.statusCode, selected.body).toBeLessThan(300);
}

/** One run of the server's own Timed work, which fails the test if a job failed. */
async function runJobs() {
  const errors: string[] = [];
  await server.root.timedWork.runner.runDue({
    logError: (line) => errors.push(line),
  });
  expect(errors).toEqual([]);
}

/** The kinds of the messages queued to this person, in kind order. */
async function queuedTo(userId: string): Promise<string[]> {
  const rows = await db
    .select({ kind: sql<string>`${outboxMessage.payload}->>'kind'` })
    .from(outboxMessage)
    .where(sql`${outboxMessage.payload}->'to'->>'userId' = ${userId}`)
    .orderBy(sql`${outboxMessage.payload}->>'kind'`, asc(outboxMessage.id));
  return rows.map(({ kind }) => kind);
}

async function ownersOf(churchId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: accessGrant.userId })
    .from(accessGrant)
    .where(
      and(eq(accessGrant.churchId, churchId), eq(accessGrant.role, 'owner')),
    )
    .orderBy(asc(accessGrant.userId), asc(accessGrant.id));
  return rows.map(({ userId }) => userId);
}

function deleteAccount(person: SignedInPerson) {
  return () => requestDeletion({ app: server.app, ...person });
}

async function membersOf(churchId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.organizationId, churchId))
    .orderBy(asc(member.userId), asc(member.id));
  return rows.map(({ userId }) => userId);
}

async function userExists(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId));
  return rows.length > 0;
}

describe('they accept an invitation', () => {
  /** Owner Otília invites Marta to Igreja Alfa; Marta has read the offer. */
  async function invited() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const person = await signedInPerson({ name: 'Marta Leme' });
    const invitationId = randomUUID();
    await buildChurchInvitation({
      db,
      id: invitationId,
      churchId: CHURCH_A,
      email: person.email,
      accessLevel: 'member',
      inviterId: owner.id,
      createdAt: new Date('2026-11-14T12:00:00Z'),
      // Better Auth reads the wall clock, not the test clock.
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const headers = { cookie: person.cookie, origin: env.CORS_ORIGIN };
    const review = await server.app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${invitationId}/review`,
      headers,
    });
    expect(review.json()).toMatchObject({ kind: 'redeemable' });
    const { reviewToken } = review.json();
    const accept = () =>
      server.app.inject({
        method: 'POST',
        url: `/api/v1/redemption/church/${invitationId}/accept`,
        headers,
        payload: { idempotencyKey: randomUUID(), reviewToken },
      });
    return { owner, person, accept };
  }

  it('accepted first: the new membership is deleted too', async () => {
    const { owner, person, accept } = await invited();

    const [accepted, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [accept, deleteAccount(person)],
    })) as [Reply, Reply];

    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await membersOf(CHURCH_A)).toEqual([owner.id]);
    expect(await userExists(person.id)).toBe(false);
  });

  it('deleted first: the invitation is unavailable', async () => {
    const { owner, person, accept } = await invited();

    const [deleted, accepted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(person), accept],
    })) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await membersOf(CHURCH_A)).toEqual([owner.id]);
    expect(await userExists(person.id)).toBe(false);
  });
});

describe('an Ownership Transfer to them', () => {
  /** Owner Otília and Marta, a plain Member of Igreja Alfa. */
  async function church() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    await selectChurch(owner, CHURCH_A);
    const start = () =>
      call({
        as: owner,
        method: 'POST',
        url: `/people/${person.memberId}/ownership-transfer`,
      });
    return { owner, person, start };
  }

  const transfers = () =>
    db
      .select({
        completedAt: ownershipTransfer.completedAt,
        cancelReason: ownershipTransfer.cancelReason,
      })
      .from(ownershipTransfer)
      .orderBy(asc(ownershipTransfer.id));

  describe('starts', () => {
    it('started first: it is cancelled and the Owner is told', async () => {
      const { owner, person, start } = await church();

      const [started, deleted] = (await raceOnChurchLock({
        churchId: CHURCH_A,
        racers: [start, deleteAccount(person)],
      })) as [Reply, Reply];

      expect(started.statusCode, started.body).toBe(201);
      expect(deleted.json()).toEqual({ kind: 'deleted' });
      expect(await transfers()).toEqual([
        { completedAt: null, cancelReason: 'receiver_left' },
      ]);
      expect(await queuedTo(owner.id)).toContain(
        'ownership_transfer_cancelled',
      );
      expect(await queuedTo(person.id)).toEqual([]);
    });

    it('deleted first: start answers not found', async () => {
      const { owner, person, start } = await church();

      const [deleted, started] = (await raceOnChurchLock({
        churchId: CHURCH_A,
        racers: [deleteAccount(person), start],
      })) as [Reply, Reply];

      expect(deleted.json()).toEqual({ kind: 'deleted' });
      expect(started.statusCode, started.body).toBe(404);
      expect(await transfers()).toEqual([]);
      expect(await ownersOf(CHURCH_A)).toEqual([owner.id]);
    });
  });

  describe('completes', () => {
    /** A transfer to Marta whose wait is over: the job's next run completes it. */
    async function due() {
      const parties = await church();
      const started = await parties.start();
      expect(started.statusCode, started.body).toBe(201);
      setTestClock({
        instant: addMilliseconds({ instant: NOW, milliseconds: DAY_MS }),
      });
      return parties;
    }

    it('completed first: they are the Owner, so the deletion is refused', async () => {
      const { person } = await due();

      const [, refused] = (await raceOnChurchLock({
        churchId: CHURCH_A,
        racers: [runJobs, deleteAccount(person)],
      })) as [unknown, Reply];

      expect(refused.statusCode, refused.body).toBe(409);
      expect(refused.json()).toMatchObject({
        error: 'ACCOUNT_DELETION_REFUSED',
      });
      expect(await ownersOf(CHURCH_A)).toEqual([person.id]);
      expect(await userExists(person.id)).toBe(true);
    });

    it('deleted first: the transfer is cancelled', async () => {
      const { owner, person } = await due();

      const [deleted] = (await raceOnChurchLock({
        churchId: CHURCH_A,
        racers: [deleteAccount(person), runJobs],
      })) as [Reply, unknown];

      expect(deleted.json()).toEqual({ kind: 'deleted' });
      expect(await transfers()).toEqual([
        { completedAt: null, cancelReason: 'receiver_left' },
      ]);
      expect(await ownersOf(CHURCH_A)).toEqual([owner.id]);
    });
  });
});

describe('a turn-off they asked for applies', () => {
  /** Admin Marta asked to turn Scheduling off; its latest time has come. */
  async function asked() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const askedAt = toDate({
      instant: addMilliseconds({ instant: NOW, milliseconds: -HOUR_MS }),
    });
    await db
      .insert(churchModule)
      .values({
        churchId: CHURCH_A,
        module: 'scheduling',
        isOn: true,
        changedAt: askedAt,
        offRequestedAt: askedAt,
        offLatestAt: toDate({ instant: NOW }),
        offRequestedById: person.id,
      })
      .onConflictDoUpdate({
        target: [churchModule.churchId, churchModule.module],
        set: {
          isOn: true,
          offRequestedAt: askedAt,
          offLatestAt: toDate({ instant: NOW }),
          offRequestedById: person.id,
        },
      });
    return { owner, person };
  }

  const isOn = async () => {
    const [row] = await db
      .select({ isOn: churchModule.isOn })
      .from(churchModule)
      .where(
        and(
          eq(churchModule.churchId, CHURCH_A),
          eq(churchModule.module, 'scheduling'),
        ),
      );
    return row?.isOn;
  };

  const turnedOffAudits = () =>
    db
      .select({
        actorId: identityAudit.actorId,
        actorName: identityAudit.actorName,
      })
      .from(identityAudit)
      .where(eq(identityAudit.action, 'module_turned_off'))
      .orderBy(asc(identityAudit.id));

  it('applied first: with its audit entry, whose name is kept as a log', async () => {
    const { person } = await asked();

    const [, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [runJobs, deleteAccount(person)],
    })) as [unknown, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await isOn()).toBe(false);
    expect(await turnedOffAudits()).toEqual([
      { actorId: null, actorName: 'Marta Leme' },
    ]);
  });

  it('deleted first: applied, without an audit row', async () => {
    const { person } = await asked();

    const [deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(person), runJobs],
    })) as [Reply, unknown];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await isOn()).toBe(false);
    expect(await turnedOffAudits()).toEqual([]);
  });
});

interface LouvorInput {
  /** The Schedule's state: `assigning` before it is published. */
  state: 'assigning' | 'published';
}

/**
 * Igreja Alfa's Louvor: Owner Otília, and Marta and Bruno, its Volunteers.
 * One Shift a week ahead, Nov 22 at 09:00, with two places of Voz.
 */
async function louvor({ state }: LouvorInput) {
  const owner = await signedInPerson({
    name: 'Otília Prado',
    churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
  });
  await selectChurch(owner, CHURCH_A);
  const ministry = await buildMinistry({
    db,
    churchId: CHURCH_A,
    name: 'Louvor',
  });
  const inMinistry = { db, churchId: CHURCH_A, ministryId: ministry.id };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  const volunteerOf = async (name: string) => {
    const person = await signedInPerson({
      name,
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const { id: volunteerId } = await buildVolunteer({
      db,
      churchId: CHURCH_A,
      userId: person.id,
    });
    await buildMinistryMembership({
      ...inMinistry,
      volunteerId,
      ministryAccessLevel: 'volunteer',
      roleIds: [role.id],
    });
    return { ...person, volunteerId };
  };
  const marta = await volunteerOf('Marta Leme');
  const bruno = await volunteerOf('Bruno Neves');
  const cycle = await buildCycle({
    db,
    churchId: CHURCH_A,
    name: 'Novembro',
    startDate: parseCalendarDay({ value: '2026-11-01' }),
    endDate: parseCalendarDay({ value: '2026-11-30' }),
    state: 'open',
  });
  const start = parseInstant({ value: '2026-11-22T09:00:00Z' });
  const end = parseInstant({ value: '2026-11-22T11:00:00Z' });
  const event = await buildEvent({
    db,
    churchId: CHURCH_A,
    cycleId: cycle.id,
    title: 'Culto',
    start,
    end,
    status: 'scheduled',
  });
  const participation = await buildMinistryParticipation({
    ...inMinistry,
    eventId: event.id,
    state,
    eventTimeBlockIds: [],
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH_A,
    eventId: event.id,
    start,
    end,
  });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const inSchedule = {
    db,
    churchId: CHURCH_A,
    participationId: participation.id,
  };
  const shift = await buildShift({
    ...inSchedule,
    eventTimeBlockId: block.id,
    start,
    end: parseInstant({ value: '2026-11-22T09:30:00Z' }),
  });
  const requirement = await buildShiftRequirement({
    ...inSchedule,
    shiftId: shift.id,
    roleId: role.id,
    sectorId: sector.id,
    peopleNeeded: 2,
  });
  const book = async (volunteerId: string) => {
    const { id } = await buildAssignment({
      ...inSchedule,
      shiftId: shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    return id;
  };
  /** Who is in the Shift now, by Volunteer: a withdrawn Assignment is cancelled. */
  const assigned = async () => {
    const rows = await db
      .select({ volunteerId: assignment.volunteerId })
      .from(assignment)
      .where(
        and(
          eq(assignment.shiftId, shift.id),
          ne(assignment.status, 'cancelled'),
        ),
      )
      .orderBy(asc(assignment.volunteerId), asc(assignment.id));
    return rows.map(({ volunteerId }) => volunteerId);
  };
  return {
    owner,
    marta,
    bruno,
    ministryId: ministry.id,
    cycleId: cycle.id,
    participationId: participation.id,
    shiftId: shift.id,
    requirementId: requirement.id,
    book,
    assigned,
  };
}

/** Holds the Scheduling calendar lock of Igreja Alfa (`acquireChurchLock`). */
function raceOnCalendarLock(racers: (() => Promise<unknown>)[]) {
  return raceOnLock({
    lock: {
      text: 'SELECT pg_advisory_xact_lock(hashtext($1))',
      values: [CHURCH_A],
    },
    waitingFor: 'pg_advisory_xact_lock',
    racers,
  });
}

/** Holds a Schedule: whatever changes it and the deletion both lock it. */
function raceOnSchedule(
  participationId: string,
  racers: (() => Promise<unknown>)[],
) {
  return raceOnLock({
    lock: {
      text: 'SELECT id FROM ministry_participation WHERE id = $1 FOR NO KEY UPDATE',
      values: [participationId],
    },
    waitingFor: 'from "ministry_participation"%for no key update',
    racers,
  });
}

describe('a Schedule is published with them in it', () => {
  async function ready() {
    const church = await louvor({ state: 'assigning' });
    await church.book(church.marta.volunteerId);
    await church.book(church.bruno.volunteerId);
    const publish = () =>
      call({
        as: church.owner,
        method: 'POST',
        url: `/assign/cycles/${church.cycleId}/publish?ministryId=${church.ministryId}`,
        payload: { confirmBelowFull: true },
      });
    return { ...church, publish };
  }

  it('published first: the Assignment is withdrawn, unsent notices to them removed', async () => {
    const { marta, bruno, publish, participationId, assigned } = await ready();

    const [published, deleted] = (await raceOnSchedule(participationId, [
      publish,
      deleteAccount(marta),
    ])) as [Reply, Reply];

    expect(published.statusCode, published.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await assigned()).toEqual([bruno.volunteerId]);
    expect(await queuedTo(marta.id)).toEqual([]);
    expect(await queuedTo(bruno.id)).toEqual(['schedule_published']);
  });

  it('deleted first: they are not in it', async () => {
    const { marta, bruno, publish, participationId, assigned } = await ready();

    const [deleted, published] = (await raceOnSchedule(participationId, [
      deleteAccount(marta),
      publish,
    ])) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(published.statusCode, published.body).toBe(200);
    expect(await assigned()).toEqual([bruno.volunteerId]);
    expect(await queuedTo(marta.id)).toEqual([]);
    expect(await queuedTo(bruno.id)).toEqual(['schedule_published']);
  });
});

describe('someone assigns them', () => {
  async function ready() {
    const church = await louvor({ state: 'published' });
    const assign = () =>
      call({
        as: church.owner,
        method: 'POST',
        url: `/assign/shifts/${church.shiftId}/assignments`,
        payload: {
          volunteerId: church.marta.volunteerId,
          shiftRequirementId: church.requirementId,
        },
      });
    return { ...church, assign };
  }

  it('assigned first: that Assignment is withdrawn', async () => {
    const { marta, assign, assigned } = await ready();

    const [made, deleted] = (await raceOnCalendarLock([
      assign,
      deleteAccount(marta),
    ])) as [Reply, Reply];

    expect(made.statusCode, made.body).toBe(201);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await assigned()).toEqual([]);
    expect(await queuedTo(marta.id)).toEqual([]);
  });

  it('deleted first: refused cleanly', async () => {
    const { marta, assign, assigned } = await ready();

    const [deleted, made] = (await raceOnCalendarLock([
      deleteAccount(marta),
      assign,
    ])) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(made.statusCode, made.body).toBe(409);
    expect(made.json()).toMatchObject({ error: 'HARD_CONSTRAINT_VIOLATION' });
    expect(await assigned()).toEqual([]);
  });
});

describe('a swap cover is undone', () => {
  /** Marta asked for a swap, and Otília put Bruno in her place. */
  async function covered() {
    const church = await louvor({ state: 'published' });
    const mine = await church.book(church.marta.volunteerId);
    await selectChurch(church.marta, CHURCH_A);
    const raised = await call({
      as: church.marta,
      method: 'POST',
      url: `/volunteer/assignments/${mine}/swap-requests`,
      payload: { note: 'cirurgia marcada' },
    });
    expect(raised.statusCode, raised.body).toBe(201);
    const swapRequestId: string = raised.json().id;
    const swapUrl = `/ministries/${church.ministryId}/swap-requests/${swapRequestId}`;
    const cover = await call({
      as: church.owner,
      method: 'POST',
      url: `${swapUrl}/cover`,
      payload: { replacementVolunteerId: church.bruno.volunteerId },
    });
    expect(cover.statusCode, cover.body).toBe(200);
    const { undoKey } = cover.json();
    expect(await church.assigned()).toEqual([church.bruno.volunteerId]);
    const undo = () =>
      call({
        as: church.owner,
        method: 'POST',
        url: `${swapUrl}/undo`,
        payload: { undoKey },
      });
    return { ...church, undo };
  }

  it('undone first: the restored Assignment is withdrawn', async () => {
    const { marta, undo, assigned } = await covered();

    const [undone, deleted] = (await raceOnCalendarLock([
      undo,
      deleteAccount(marta),
    ])) as [Reply, Reply];

    expect(undone.statusCode, undone.body).toBe(204);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await assigned()).toEqual([]);
  });

  it('deleted first: the undo is refused', async () => {
    const { marta, bruno, undo, assigned } = await covered();

    const [deleted, undone] = (await raceOnCalendarLock([
      deleteAccount(marta),
      undo,
    ])) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(undone.statusCode, undone.body).toBe(409);
    expect(undone.json()).toMatchObject({ error: 'SWAP_REQUEST_CHANGED' });
    expect(await assigned()).toEqual([bruno.volunteerId]);
  });
});

describe('another session of theirs makes a request', () => {
  /** Marta, signed in twice, asks for a swap from her second session. */
  async function twice() {
    const church = await louvor({ state: 'published' });
    const mine = await church.book(church.marta.volunteerId);
    const other = {
      ...church.marta,
      cookie: await signIn({ app: server.app, email: church.marta.email }),
    };
    await selectChurch(other, CHURCH_A);
    const raise = () =>
      call({
        as: other,
        method: 'POST',
        url: `/volunteer/assignments/${mine}/swap-requests`,
        payload: { note: 'cirurgia marcada' },
      });
    const swapRequests = () =>
      db.select({ id: swapRequest.id }).from(swapRequest);
    return { ...church, raise, swapRequests };
  }

  it('the request first: it finishes, and what it wrote is deleted', async () => {
    const { marta, raise, swapRequests, participationId } = await twice();

    const [raised, deleted] = (await raceOnSchedule(participationId, [
      raise,
      deleteAccount(marta),
    ])) as [Reply, Reply];

    expect(raised.statusCode, raised.body).toBe(201);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await swapRequests()).toEqual([]);
  });

  it('deleted first: 401, never a 500', async () => {
    const { marta, raise, swapRequests, participationId } = await twice();

    const [deleted, raised] = (await raceOnSchedule(participationId, [
      deleteAccount(marta),
      raise,
    ])) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(raised.statusCode, raised.body).toBe(401);
    expect(await swapRequests()).toEqual([]);
  });
});

describe('another session of theirs declines an invitation', () => {
  /** Marta, signed in twice, was invited to lead Louvor; her second session declines. */
  async function invited() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const marta = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH_A,
      name: 'Louvor',
    });
    const invitation = await buildMinistryInvitation({
      db,
      churchId: CHURCH_A,
      ministryId: ministry.id,
      inviteeUserId: marta.id,
      inviterId: owner.id,
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const other = {
      ...marta,
      cookie: await signIn({ app: server.app, email: marta.email }),
    };
    const decline = () =>
      call({
        as: other,
        method: 'POST',
        url: `/redemption/ministry/${invitation.id}/decline`,
      });
    /** The invitations still addressed to her. */
    const addressedTo = (userId: string) =>
      db
        .select({ id: ministryInvitation.id })
        .from(ministryInvitation)
        .where(eq(ministryInvitation.inviteeUserId, userId));
    return { marta, decline, addressedTo };
  }

  it('the decline first: it finishes, and the deletion then goes on', async () => {
    const { marta, decline, addressedTo } = await invited();

    const [declined, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [decline, deleteAccount(marta)],
    })) as [Reply, Reply];

    expect(declined.statusCode, declined.body).toBe(200);
    expect(declined.json()).toEqual({ kind: 'declined' });
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await userExists(marta.id)).toBe(false);
    expect(await addressedTo(marta.id)).toEqual([]);
  });

  it('deleted first: the invitation is unavailable, never a 500', async () => {
    const { marta, decline, addressedTo } = await invited();

    const [deleted, declined] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(marta), decline],
    })) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(declined.statusCode, declined.body).toBe(200);
    expect(declined.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await addressedTo(marta.id)).toEqual([]);
  });
});

describe('someone accepts an admin invitation while the operator deletes the Church’s only member (W8)', () => {
  /** Owner Otília is Igreja Alfa's only member; she invited Ana as an Admin, who has read the offer. */
  async function invitedAdmin() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const ana = await signedInPerson({ name: 'Ana Lima' });
    const invitationId = randomUUID();
    await buildChurchInvitation({
      db,
      id: invitationId,
      churchId: CHURCH_A,
      email: ana.email,
      accessLevel: 'admin',
      inviterId: owner.id,
      createdAt: new Date('2026-11-14T12:00:00Z'),
      // Better Auth reads the wall clock, not the test clock.
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const headers = { cookie: ana.cookie, origin: env.CORS_ORIGIN };
    const review = await server.app.inject({
      method: 'GET',
      url: `/api/v1/redemption/church/${invitationId}/review`,
      headers,
    });
    expect(review.json()).toMatchObject({ kind: 'redeemable' });
    const { reviewToken } = review.json();
    const accept = () =>
      server.app.inject({
        method: 'POST',
        url: `/api/v1/redemption/church/${invitationId}/accept`,
        headers,
        payload: { idempotencyKey: randomUUID(), reviewToken },
      });
    // The operator confirmed Igreja Alfa from the preview, when Otília was alone in it.
    const operatorDeletes = () =>
      server.root.operatorAccountDeletion.deleteAccountByOperator({
        userId: UserId.from(owner.id),
        deletedChurchIds: [ChurchId.from(CHURCH_A)],
      });
    return { owner, ana, accept, operatorDeletes };
  }

  async function churchExists(churchId: string): Promise<boolean> {
    const rows = await db
      .select({ id: church.id })
      .from(church)
      .where(eq(church.id, churchId));
    return rows.length > 0;
  }

  it('accepted first: the Church has another member, and the deletion is refused', async () => {
    const { owner, ana, accept, operatorDeletes } = await invitedAdmin();

    const [accepted, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [accept, operatorDeletes],
    })) as [Reply, unknown];

    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    expect(deleted).toEqual({
      kind: 'refused',
      refusals: [
        {
          module: 'core',
          reason: 'church-owner',
          churchId: CHURCH_A,
          churchName: 'Igreja Alfa',
        },
        {
          module: 'core',
          reason: 'not-sole-member',
          churchId: CHURCH_A,
          churchName: 'Igreja Alfa',
        },
      ],
    });
    expect(await churchExists(CHURCH_A)).toBe(true);
    expect(await membersOf(CHURCH_A)).toEqual([owner.id, ana.id].sort());
    expect(await ownersOf(CHURCH_A)).toEqual([owner.id]);
    expect(await userExists(owner.id)).toBe(true);
  });

  it('deleted first: the Church is gone, and the invitation is unavailable', async () => {
    const { owner, ana, accept, operatorDeletes } = await invitedAdmin();

    const [deleted, accepted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [operatorDeletes, accept],
    })) as [unknown, Reply];

    expect(deleted).toEqual({
      kind: 'deleted',
      deletedChurchIds: [CHURCH_A],
      logoRemovalFailures: [],
      photoRemovalFailed: false,
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await churchExists(CHURCH_A)).toBe(false);
    expect(await membersOf(CHURCH_A)).toEqual([]);
    expect(await userExists(owner.id)).toBe(false);
    expect(await userExists(ana.id)).toBe(true);
  });
});

describe('an Admin resends the invitation sent to them', () => {
  /** Otília invited Marta, a Church Member, to lead Louvor and resends it. */
  async function invited() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const marta = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    await selectChurch(owner, CHURCH_A);
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH_A,
      name: 'Louvor',
    });
    const invitation = await buildMinistryInvitation({
      db,
      churchId: CHURCH_A,
      ministryId: ministry.id,
      inviteeUserId: marta.id,
      inviterId: owner.id,
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const resend = () =>
      call({
        as: owner,
        method: 'POST',
        url: `/ministries/${ministry.id}/invitations/${invitation.id}/resend`,
      });
    const invitationNow = async () => {
      const [row] = await db
        .select({
          status: ministryInvitation.status,
          inviteeUserId: ministryInvitation.inviteeUserId,
        })
        .from(ministryInvitation)
        .where(eq(ministryInvitation.id, invitation.id));
      return row;
    };
    return { marta, resend, invitationNow };
  }

  it('resent first: the new message to them is removed with the invitation', async () => {
    const { marta, resend, invitationNow } = await invited();

    const [resent, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [resend, deleteAccount(marta)],
    })) as [Reply, Reply];

    expect(resent.statusCode, resent.body).toBe(200);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await queuedTo(marta.id)).toEqual([]);
    expect(await invitationNow()).toEqual({
      status: 'canceled',
      inviteeUserId: null,
    });
  });

  it('deleted first: the resend finds it no longer pending', async () => {
    const { marta, resend, invitationNow } = await invited();

    const [deleted, resent] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(marta), resend],
    })) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(resent.statusCode, resent.body).toBe(409);
    expect(resent.json()).toMatchObject({ error: 'INVITATION_NOT_PENDING' });
    expect(await queuedTo(marta.id)).toEqual([]);
    expect(await invitationNow()).toEqual({
      status: 'canceled',
      inviteeUserId: null,
    });
  });
});

describe('another session of theirs revokes an invitation they sent', () => {
  /** Marta, an Admin signed in twice, invited João: as Administrador and to lead Louvor. */
  async function sent() {
    await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const marta = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const joao = await signedInPerson({ name: 'João Reis' });
    const adminOfferId = randomUUID();
    await buildChurchInvitation({
      db,
      id: adminOfferId,
      churchId: CHURCH_A,
      email: joao.email,
      accessLevel: 'admin',
      inviterId: marta.id,
      createdAt: new Date('2026-11-14T12:00:00Z'),
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH_A,
      name: 'Louvor',
    });
    const leaderOffer = await buildMinistryInvitation({
      db,
      churchId: CHURCH_A,
      ministryId: ministry.id,
      inviteeUserId: joao.id,
      inviterId: marta.id,
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const other = {
      ...marta,
      cookie: await signIn({ app: server.app, email: marta.email }),
    };
    await selectChurch(other, CHURCH_A);
    const revokeAdminOffer = () =>
      call({
        as: other,
        method: 'POST',
        url: `/invitations/church/${adminOfferId}/revoke`,
      });
    const revokeLeaderOffer = () =>
      call({
        as: other,
        method: 'POST',
        url: `/ministries/${ministry.id}/invitations/${leaderOffer.id}/revoke`,
      });
    /** What is left of who sent and who revoked both offers, the Administrador one first. */
    const offersNow = () =>
      db.execute<{
        status: string;
        inviter: string | null;
        by: string | null;
      }>(
        sql`select status, inviter, by from (
              select 1 as offer, status, inviter_id as inviter, canceled_by_id as by
              from invitation where id = ${adminOfferId}
              union all
              select 2, status::text, inviter_id, canceled_by_id
              from ministry_invitation where id = ${leaderOffer.id}
            ) as offers order by offer`,
      );
    return { marta, revokeAdminOffer, revokeLeaderOffer, offersNow };
  }

  it.each([
    ['the Administrador offer', 'revokeAdminOffer', 'canceled', 'pending'],
    ['the Ministry offer', 'revokeLeaderOffer', 'pending', 'canceled'],
  ] as const)('revoked first (%s): it finishes, and the deletion then goes on', async (_label, which, adminStatus, leaderStatus) => {
    const offers = await sent();

    const [revoked, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [offers[which], deleteAccount(offers.marta)],
    })) as [Reply, Reply];

    expect(revoked.statusCode, revoked.body).toBe(204);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await userExists(offers.marta.id)).toBe(false);
    expect((await offers.offersNow()).rows).toEqual([
      { status: adminStatus, inviter: null, by: null },
      { status: leaderStatus, inviter: null, by: null },
    ]);
  });

  it.each([
    ['the Administrador offer', 'revokeAdminOffer'],
    ['the Ministry offer', 'revokeLeaderOffer'],
  ] as const)('deleted first (%s): 401, never a 500, and both offers stay valid', async (_label, which) => {
    const offers = await sent();

    const [deleted, revoked] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(offers.marta), offers[which]],
    })) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(revoked.statusCode, revoked.body).toBe(401);
    expect((await offers.offersNow()).rows).toEqual([
      { status: 'pending', inviter: null, by: null },
      { status: 'pending', inviter: null, by: null },
    ]);
  });
});

describe('another session of theirs archives a Ministry they invited someone to', () => {
  /** Marta, an Admin signed in twice, invited João to lead Louvor. */
  async function invited() {
    await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const marta = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const joao = await signedInPerson({ name: 'João Reis' });
    const ministry = await buildMinistry({
      db,
      churchId: CHURCH_A,
      name: 'Louvor',
    });
    const offer = await buildMinistryInvitation({
      db,
      churchId: CHURCH_A,
      ministryId: ministry.id,
      inviteeUserId: joao.id,
      inviterId: marta.id,
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
    const other = {
      ...marta,
      cookie: await signIn({ app: server.app, email: marta.email }),
    };
    await selectChurch(other, CHURCH_A);
    const archive = () =>
      call({
        as: other,
        method: 'POST',
        url: `/ministries/${ministry.id}/archive`,
      });
    /** The offer and its Ministry now. */
    const now = async () => {
      const [row] = (
        await db.execute<{
          status: string;
          inviter: string | null;
          by: string | null;
          archived: boolean;
        }>(
          sql`select i.status::text as status, i.inviter_id as inviter,
                i.canceled_by_id as by, m.deleted_at is not null as archived
              from ministry_invitation i join ministry m on m.id = i.ministry_id
              where i.id = ${offer.id}`,
        )
      ).rows;
      return row;
    };
    return { marta, archive, now };
  }

  it('archived first: it finishes, and the deletion then goes on', async () => {
    const { marta, archive, now } = await invited();

    const [archived, deleted] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [archive, deleteAccount(marta)],
    })) as [Reply, Reply];

    expect(archived.statusCode, archived.body).toBe(204);
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await userExists(marta.id)).toBe(false);
    expect(await now()).toEqual({
      status: 'canceled',
      inviter: null,
      by: null,
      archived: true,
    });
  });

  it('deleted first: 401, never a 500, and the Ministry and its offer stay', async () => {
    const { marta, archive, now } = await invited();

    const [deleted, archived] = (await raceOnChurchLock({
      churchId: CHURCH_A,
      racers: [deleteAccount(marta), archive],
    })) as [Reply, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(archived.statusCode, archived.body).toBe(401);
    expect(await now()).toEqual({
      status: 'pending',
      inviter: null,
      by: null,
      archived: false,
    });
  });
});

describe('the deletion waits on a lock (W7)', () => {
  it('logs the time it committed, not the time it was asked', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const marta = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const committedAt = addMilliseconds({
      instant: NOW,
      milliseconds: HOUR_MS,
    });
    const holder = await connect();
    let deleting: Promise<Reply> | undefined;
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        [CHURCH_A],
      );
      deleting = deleteAccount(marta)();
      await waitForWaiters({
        holder,
        count: 1,
        query: 'from "church"%for no key update',
      });
      // A backup taken now still holds the account: the line must not predate it.
      setTestClock({ instant: committedAt });
      await holder.query('COMMIT');
      expect((await deleting).json()).toEqual({ kind: 'deleted' });
    } finally {
      await holder.end();
      await deleting?.catch(() => undefined);
    }

    const lines = info.mock.calls
      .filter(([tag]) => tag === '[AccountDeletion] deleted')
      .map(([, entry]) => JSON.parse(String(entry)));
    info.mockRestore();
    expect(lines).toEqual([
      {
        userId: marta.id,
        deletedAt: toDate({ instant: committedAt }).toISOString(),
        by: 'person',
        deletedChurchIds: [],
      },
    ]);
  });
});

describe('the only member uploads a logo while the operator deletes her Church (W8)', () => {
  /** Owner Otília is Igreja Alfa's only member, with Igreja Alfa active. */
  async function soleOwnerUploading() {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    await selectChurch(owner, CHURCH_A);
    const bytes = await sharp({
      create: { width: 200, height: 150, channels: 3, background: '#123456' },
    })
      .png()
      .toBuffer();
    const { payload, headers } = multipartFile({
      field: 'file',
      filename: 'logo.png',
      contentType: 'image/png',
      bytes,
    });
    const upload = () =>
      server.app.inject({
        method: 'PUT',
        url: '/api/v1/church-settings/logo',
        headers: { ...headers, cookie: owner.cookie, origin: env.CORS_ORIGIN },
        payload,
      });
    const operatorDeletes = () =>
      server.root.operatorAccountDeletion.deleteAccountByOperator({
        userId: UserId.from(owner.id),
        deletedChurchIds: [ChurchId.from(CHURCH_A)],
      });
    return { owner, upload, operatorDeletes };
  }

  const DELETED = {
    kind: 'deleted',
    deletedChurchIds: [CHURCH_A],
    logoRemovalFailures: [],
    photoRemovalFailed: false,
  };

  async function logoFiles(): Promise<string[]> {
    return objectStorage.list({
      prefix: churchLogoPrefix({ churchId: ChurchId.from(CHURCH_A) }),
    });
  }

  async function churchExists(): Promise<boolean> {
    const rows = await db
      .select({ id: church.id })
      .from(church)
      .where(eq(church.id, CHURCH_A));
    return rows.length > 0;
  }

  it('uploaded first: the logo is published, then deleted with the Church', async () => {
    const { owner, upload, operatorDeletes } = await soleOwnerUploading();
    const churchHolder = await connect();
    const userHolder = await connect();
    try {
      await churchHolder.query('BEGIN');
      await churchHolder.query(
        'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        [CHURCH_A],
      );
      // The deletion then waits at her User, after the Church, until the upload has answered.
      await userHolder.query('BEGIN');
      await userHolder.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [
        owner.id,
      ]);
      const uploading = upload();
      await waitForWaiters({
        holder: churchHolder,
        count: 1,
        query: '"church"',
      });
      const deleting = operatorDeletes();
      await waitForWaiters({
        holder: churchHolder,
        count: 2,
        query: '"church"',
      });
      await churchHolder.query('COMMIT');

      const uploaded = await uploading;
      expect(uploaded.statusCode, uploaded.body).toBe(200);
      expect(await logoFiles()).toEqual([uploaded.json().logoKey]);
      await userHolder.query('COMMIT');
      expect(await deleting).toEqual(DELETED);
    } finally {
      await churchHolder.end();
      await userHolder.end();
    }

    expect(await churchExists()).toBe(false);
    expect(await logoFiles()).toEqual([]);
  });

  it('deleted first at the Church: the upload is signed out and leaves no file', async () => {
    const { upload, operatorDeletes } = await soleOwnerUploading();

    const [deleted, uploaded] = (await raceOnLock({
      lock: {
        text: 'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
        values: [CHURCH_A],
      },
      // The deletion's lock and the upload's write of its key.
      waitingFor: '"church"',
      racers: [operatorDeletes, upload],
    })) as [unknown, Reply];

    expect(deleted).toEqual(DELETED);
    // Her session went with her account: the request answers signed out.
    expect(uploaded.statusCode, uploaded.body).toBe(401);
    expect(await churchExists()).toBe(false);
    expect(await logoFiles()).toEqual([]);
  });

  it('deleted first, while the upload was still storing its file: no file is left', async () => {
    const { upload, operatorDeletes } = await soleOwnerUploading();
    const put = objectStorage.holdNextPut();
    const uploading = upload();
    await put.reached;

    expect(await operatorDeletes()).toEqual(DELETED);
    put.release();
    const uploaded = await uploading;

    // Her session went with her account: the request answers signed out.
    expect(uploaded.statusCode, uploaded.body).toBe(401);
    expect(await churchExists()).toBe(false);
    expect(await logoFiles()).toEqual([]);
  });
});
