import { churchModule, event, ministryParticipation, shift } from '@church/db';
import { env } from '@church/env/server';
import {
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { SchedulingAccountDeletionShare } from '@/modules/scheduling/application/scheduling-account-deletion-share';
import { UsualSetupStaffingSeeder } from '@/modules/scheduling/application/usual-setup-staffing-seeder';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleSchedulingRetentionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-retention.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { buildAssignment, buildCycle } from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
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
import { moduleCalls } from '@/tests/test-support/church-modules';
import {
  isHeldBefore,
  restoreWatchedCalls,
  untilWaitingOrDone,
  type WatchedCall,
  watchCall,
} from '@/tests/test-support/held-calls';
import { buildLaunchPrices } from '@/tests/test-support/price-table';
import {
  DELETION_AT,
  type FilledChurch,
  plantFilledChurch,
} from '@/tests/test-support/retention-filled-church';
import { buildRetentionJob } from '@/tests/test-support/retention-job';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * #1820's test 7: each path that writes the Church's Scheduling data races the
 * deletion on real connections, in both orders. The side that goes first is
 * held inside its own transaction, after it has read what it acts on; the
 * other side then runs until it waits for a lock (or, with the protection
 * removed, until it is done), and only then is the first let go. So removing
 * a protection fails on the rows, not on a timeout (step3-report.md).
 */

const FILLED = '9c111111-1111-4111-8111-111111111111';

interface Reply {
  statusCode: number;
  body: string;
  json(): unknown;
}

let server: UserHeaderApp;
let accounts: AccountDeletionApp;
let job: RetainOffModuleDataJob;
const logged: string[] = [];
let filled: FilledChurch;
/** What each watched call did, in the order it returned. */
let events: string[];

beforeAll(async () => {
  server = await startUserHeaderApp();
  accounts = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
  await accounts.app.close();
});

beforeEach(async () => {
  await truncateAll();
  setTestClock({ instant: parseInstant({ value: '2027-01-04T12:00:00Z' }) });
  await buildLaunchPrices();
  filled = await plantFilledChurch({
    churchId: FILLED,
    holdsSharedProfile: true,
    slug: 'ret-race',
    isOff: true,
  });
  logged.length = 0;
  events = [];
  job = buildRetentionJob({ logged });
  // Everything is due: the job deletes C1 unless something else gets there first.
  setTestClock({ instant: DELETION_AT });
});

afterEach(() => {
  restoreWatchedCalls();
  resetClock();
});

const runJob = () => job.run();

const inFilled = (input: { churchId: string }) =>
  String(input.churchId) === FILLED;

/** Records the deletion's steps 1 to 14; held before they run when asked. */
const watchDeletion = (hold?: 'before') =>
  watchCall({
    prototype: DrizzleSchedulingRetentionRepository.prototype,
    method: 'deleteChurchData',
    label: 'deletion',
    events,
    hold,
  });

/** Records each availability check written in C1; held after the first when asked. */
const watchChecks = (hold?: 'after') =>
  watchCall({
    prototype: DrizzleAvailabilityCheckRepository.prototype,
    method: 'createMany',
    label: 'check written',
    events,
    hold,
    counts: (input: { churchId: string; checks: unknown[] }) =>
      inFilled(input) && input.checks.length > 0,
  });

/**
 * Holds `held` inside `first`'s transaction, runs `second` until it waits for
 * a lock or is done, then lets `first` go on. Answers both results.
 */
async function raceHeld(
  held: WatchedCall,
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
): Promise<[unknown, unknown]> {
  const running = first();
  if (!(await isHeldBefore(held, running))) {
    const answer = (await running) as Partial<Reply> | undefined;
    throw new Error(
      `the first side ended without reaching the held call: ${answer?.statusCode} ${answer?.body}`,
    );
  }
  const other = second();
  await untilWaitingOrDone(other);
  held.release();
  return (await Promise.all([running, other])) as [unknown, unknown];
}

async function countOf(table: string) {
  const { rows } = await db.execute<{ count: number }>(sql`
    select count(*)::int as count from ${sql.identifier(table)}
    where church_id = ${FILLED}`);
  return rows[0]?.count ?? 0;
}

async function moduleState() {
  const [row] = await db
    .select({
      isOn: churchModule.isOn,
      dataDeletedAt: churchModule.dataDeletedAt,
    })
    .from(churchModule)
    .where(
      and(
        eq(churchModule.churchId, FILLED),
        eq(churchModule.module, 'scheduling'),
      ),
    );
  return row;
}

/** `label` happened, every time, before the deletion's steps ran. */
function expectBeforeDeletion(label: string) {
  expect(events.at(-1)).toBe('deletion');
  expect(events.slice(0, -1)).toContain(label);
  expect(events.filter((done) => done === 'deletion')).toHaveLength(1);
}

const deletedLines = () =>
  logged.filter((line) => line.startsWith('[ModuleRetention] deleted'));

async function expectDeleted() {
  expect(await countOf('assignment')).toBe(0);
  expect(await countOf('availability_check')).toBe(0);
  expect(await countOf('shift_requirement')).toBe(0);
  expect((await moduleState())?.dataDeletedAt).not.toBeNull();
  expect(deletedLines()).toHaveLength(1);
}

/** A Church member with a password and a Volunteer profile, outside Ministry M1. */
async function signedInMember(key: string) {
  const person = {
    id: `ret-race-${key}`,
    name: `Pessoa ${key}`,
    email: `${key}@race.test`,
  };
  await seedAccount(person);
  await buildChurchMembership({
    db,
    churchId: FILLED,
    userId: person.id,
    accessLevel: 'member',
  });
  const volunteer = await buildVolunteer({
    db,
    churchId: FILLED,
    userId: person.id,
  });
  const cookie = await signIn({ app: accounts.app, email: person.email });
  return { ...person, volunteerId: volunteer.id, cookie };
}

describe('against turning on', () => {
  const turnOn = () =>
    moduleCalls(() => server).turn({
      as: filled.user('own'),
      church: FILLED,
      isOn: true,
    });
  const watchTurnOn = (hold?: 'before') =>
    watchCall({
      prototype: DrizzleChurchModuleRepository.prototype,
      method: 'saveOn',
      label: 'turned on',
      events,
      hold,
      counts: inFilled,
    });

  it('turned on first: the deletion reads "on" and skips; nothing is deleted', async () => {
    const before = await countOf('assignment');
    watchDeletion();
    // Held under the Church lock, after it read the Module off, before it writes.
    const held = watchTurnOn('before');

    const [turned] = (await raceHeld(held, turnOn, runJob)) as [Reply, unknown];

    expect(turned.statusCode, turned.body).toBe(200);
    expect(events).toEqual(['turned on']);
    expect(await moduleState()).toEqual({ isOn: true, dataDeletedAt: null });
    expect(await countOf('assignment')).toBe(before);
    expect(deletedLines()).toEqual([]);
  });

  it('deleted first: the turn-on waits, then turns on an empty Module', async () => {
    watchTurnOn();
    const held = watchDeletion('before');

    const [, turned] = (await raceHeld(held, runJob, turnOn)) as [
      unknown,
      Reply,
    ];

    expect(turned.statusCode, turned.body).toBe(200);
    expect(events).toEqual(['deletion', 'turned on']);
    await expectDeleted();
    expect((await moduleState())?.isOn).toBe(true);
  });
});

const checksOf = async (volunteerId: string) => {
  const { rows } = await db.execute<{ count: number }>(sql`
    select count(*)::int as count from availability_check c
    join ministry_membership m on m.id = c.ministry_membership_id
    where c.church_id = ${FILLED} and m.volunteer_id = ${volunteerId}`);
  return rows[0]?.count ?? 0;
};

describe('against an invitation accepted into a Ministry with an open ask', () => {
  /** Part B's open ask Q1 is M1's in K1; this member is invited to M1. */
  async function invited() {
    const person = await signedInMember('invited');
    const invitation = await buildMinistryInvitation({
      db,
      churchId: FILLED,
      ministryId: filled.id('M1'),
      inviteeUserId: person.id,
      inviterId: filled.user('own'),
      expiresAt: new Date('2028-03-10T12:00:00Z'),
      // R1 is what K1's requirements ask for, so the acceptance asks them.
      roleIds: [filled.id('R1')],
    });
    const headers = { cookie: person.cookie, origin: env.CORS_ORIGIN };
    const review = await accounts.app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${invitation.id}`,
      headers,
    });
    const { reviewToken } = review.json() as { reviewToken: string };
    const accept = () =>
      accounts.app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
        headers,
        payload: { idempotencyKey: crypto.randomUUID(), reviewToken },
      });
    return { person, accept };
  }

  it('accepted first: its availability check is written, then deleted', async () => {
    const { person, accept } = await invited();
    watchDeletion();
    // Held after it read the ask and wrote its check, before it commits.
    const held = watchChecks('after');

    const [accepted] = (await raceHeld(held, accept, runJob)) as [
      Reply,
      unknown,
    ];

    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    expectBeforeDeletion('check written');
    await expectDeleted();
    expect(await checksOf(person.volunteerId)).toBe(0);
  });

  it('deleted first: the acceptance finds no ask and writes nothing', async () => {
    const { person, accept } = await invited();
    watchChecks();
    const held = watchDeletion('before');

    const [, accepted] = (await raceHeld(held, runJob, accept)) as [
      unknown,
      Reply,
    ];

    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    expect(events).toEqual(['deletion']);
    await expectDeleted();
    expect(await checksOf(person.volunteerId)).toBe(0);
  });
});

describe('against a member joining a Ministry with an open ask', () => {
  const join = () =>
    server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/ministries/${filled.id('M1')}/members`,
      payload: {
        memberId: filled.id('CM-fin'),
        ministryAccessLevel: 'volunteer',
        roleIds: [filled.id('R1')],
      },
    });

  it('joined first: the availability check is written, then deleted', async () => {
    watchDeletion();
    const held = watchChecks('after');

    const [joined] = (await raceHeld(held, join, runJob)) as [Reply, unknown];

    expect(joined.statusCode, joined.body).toBe(201);
    expectBeforeDeletion('check written');
    await expectDeleted();
  });

  it('deleted first: the join finds no ask and writes nothing', async () => {
    watchChecks();
    const held = watchDeletion('before');

    const [, joined] = (await raceHeld(held, runJob, join)) as [unknown, Reply];

    expect(joined.statusCode, joined.body).toBe(201);
    expect(events).toEqual(['deletion']);
    await expectDeleted();
  });
});

describe('against opening a Draft Cycle that Usual Setup would pre-fill', () => {
  let draftId: string;

  /** A Draft of its own, with no staffing: two Sundays from ET1, whose block US1 staffs. */
  beforeEach(async () => {
    const draft = await buildCycle({
      db,
      churchId: FILLED,
      name: 'Maio',
      startDate: parseCalendarDay({ value: '2028-05-01' }),
      endDate: parseCalendarDay({ value: '2028-05-14' }),
      state: 'draft',
    });
    draftId = draft.id;
    const applied = await server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/admin/cycles/${draftId}/apply-templates`,
      payload: { templateIds: [filled.id('ET1')] },
    });
    expect(applied.statusCode, applied.body).toBeLessThan(300);
  });

  const open = () =>
    server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/admin/cycles/${draftId}/open`,
      payload: {},
    });
  const watchSetup = (hold?: 'after') =>
    watchCall({
      prototype: UsualSetupStaffingSeeder.prototype,
      method: 'loadSetup',
      label: 'setup read',
      events,
      hold,
      counts: inFilled,
    });

  /** The Shifts of the Draft's Events. */
  async function draftShifts() {
    return await db
      .select({ id: shift.id })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(and(eq(event.churchId, FILLED), eq(event.cycleId, draftId)));
  }

  it('opened first: what it pre-filled is deleted like the rest, its Shifts kept as shells', async () => {
    watchDeletion();
    // Held under the calendar lock, after it read Usual Setup, before it writes.
    const held = watchSetup('after');

    const [opened] = (await raceHeld(held, open, runJob)) as [Reply, unknown];

    expect(opened.statusCode, opened.body).toBeLessThan(300);
    expectBeforeDeletion('setup read');
    await expectDeleted();
    // The Cycle is Open now and its Events are to come: their Shifts stay, empty.
    expect(await draftShifts()).not.toEqual([]);
  });

  it('deleted first: the open waits, finds no Usual Setup and writes no requirement', async () => {
    watchSetup();
    const held = watchDeletion('before');

    const [, opened] = (await raceHeld(held, runJob, open)) as [unknown, Reply];

    expect(opened.statusCode, opened.body).toBeLessThan(300);
    expect(events[0]).toBe('deletion');
    // Serves a block is Core's and stays, so Open still writes Shift shells;
    // with Usual Setup gone, none has a requirement.
    await expectDeleted();
  });
});

describe('against an Event added to an Open Cycle', () => {
  const add = () =>
    server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/admin/cycles/${filled.id('K1')}/events`,
      payload: {
        title: 'Vigília',
        start: '2028-03-20T22:00:00.000Z',
        end: '2028-03-20T23:00:00.000Z',
        eventTimeBlocks: [
          {
            label: 'Noite',
            startTime: '2028-03-20T22:00:00.000Z',
            endTime: '2028-03-20T23:00:00.000Z',
          },
        ],
      },
    });
  const watchParticipations = (hold?: 'after') =>
    watchCall({
      prototype: DrizzleMinistryParticipationRepository.prototype,
      method: 'seedParticipations',
      label: 'participations written',
      events,
      hold,
      counts: inFilled,
    });

  /** The added Event's participations: each an empty one, at the first stage. */
  async function addedParticipations() {
    return await db
      .select({
        state: ministryParticipation.state,
        touchedAt: ministryParticipation.touchedAt,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(and(eq(event.churchId, FILLED), eq(event.title, 'Vigília')));
  }

  // An outcome race (step-1 table F): the calendar lock it shares is proven by
  // the Draft race above.
  it('added first: its participation is kept as a shell', async () => {
    watchDeletion();
    const held = watchParticipations('after');

    const [added] = (await raceHeld(held, add, runJob)) as [Reply, unknown];

    expect(added.statusCode, added.body).toBe(201);
    expectBeforeDeletion('participations written');
    await expectDeleted();
    const kept = await addedParticipations();
    expect(kept).not.toEqual([]);
    for (const row of kept) {
      expect(row).toEqual({ state: 'preparing', touchedAt: null });
    }
  });

  it('deleted first: it waits, then writes an empty participation', async () => {
    watchParticipations();
    const held = watchDeletion('before');

    const [, added] = (await raceHeld(held, runJob, add)) as [unknown, Reply];

    expect(added.statusCode, added.body).toBe(201);
    expect(events[0]).toBe('deletion');
    await expectDeleted();
    const written = await addedParticipations();
    expect(written).not.toEqual([]);
    for (const row of written) {
      expect(row).toEqual({ state: 'preparing', touchedAt: null });
    }
  });
});

describe('against a volunteer deleting their account (#1775)', () => {
  const userExists = async (userId: string) => {
    const { rows } = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from "user" where id = ${userId}`,
    );
    return (rows[0]?.count ?? 0) > 0;
  };

  /** A member of M1 with an Assignment on S3 (a kept Shift) and an availability check in K1. */
  async function leaving() {
    const person = await signedInMember('leaving');
    const membership = await buildMinistryMembership({
      db,
      churchId: FILLED,
      ministryId: filled.id('M1'),
      volunteerId: person.volunteerId,
      ministryAccessLevel: 'volunteer',
      roleIds: [filled.id('R1')],
    });
    const check = await buildAvailabilityCheck({
      db,
      churchId: FILLED,
      cycleId: filled.id('K1'),
      ministryMembershipId: membership.id,
      state: 'confirmed',
    });
    const [s3] = await db
      .select({ participationId: shift.participationId })
      .from(shift)
      .where(eq(shift.id, filled.id('S3')));
    const assigned = await buildAssignment({
      db,
      churchId: FILLED,
      participationId: s3?.participationId ?? '',
      shiftId: filled.id('S3'),
      shiftRequirementId: filled.id('SR3'),
      volunteerId: person.volunteerId,
      roleId: filled.id('R1'),
      status: 'pending',
    });
    const deleteAccount = () =>
      requestDeletion({ app: accounts.app, cookie: person.cookie });
    return {
      person,
      checkId: check.id,
      assignmentId: assigned.id,
      deleteAccount,
    };
  }

  /** The account deletion's Scheduling share, recorded once it has run. */
  const watchShare = () =>
    watchCall({
      prototype: SchedulingAccountDeletionShare.prototype,
      method: 'delete',
      label: 'account share',
      events,
      counts: (input: { churchIds: string[] }) =>
        input.churchIds.map(String).includes(FILLED),
    });

  /** None of the leaving volunteer's Scheduling rows is left. */
  async function expectNoneLeft(rows: {
    checkId: string;
    assignmentId: string;
  }) {
    const { rows: left } = await db.execute<{ count: number }>(sql`
      select (select count(*) from availability_check where id = ${rows.checkId})
        + (select count(*) from assignment where id = ${rows.assignmentId})
        as count`);
    expect(Number(left[0]?.count)).toBe(0);
  }

  it('account deleted first: its share runs, then retention deletes the rest', async () => {
    const planted = await leaving();
    watchDeletion();
    watchShare();
    // Held right after it took the Church lock, before the calendar lock: the
    // deletion, in the same lock order, waits; in another order it deadlocks.
    const held = watchCall({
      prototype: DrizzleChurchAccessRepository.prototype,
      method: 'lockChurch',
      label: 'church locked',
      events,
      hold: 'after',
      counts: inFilled,
    });

    const [deleted] = (await raceHeld(held, planted.deleteAccount, runJob)) as [
      Reply,
      unknown,
    ];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(events.filter((done) => done !== 'church locked')).toEqual([
      'account share',
      'deletion',
    ]);
    expect(await userExists(planted.person.id)).toBe(false);
    await expectDeleted();
    await expectNoneLeft(planted);
  });

  it('retention first: the account deletion’s Scheduling share finds nothing', async () => {
    const planted = await leaving();
    watchShare();
    const held = watchDeletion('before');

    const [, deleted] = (await raceHeld(
      held,
      runJob,
      planted.deleteAccount,
    )) as [unknown, Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(events).toEqual(['deletion', 'account share']);
    expect(await userExists(planted.person.id)).toBe(false);
    await expectDeleted();
    await expectNoneLeft(planted);
  });
});

describe('against a second run of the job (a lease taken again)', () => {
  it('the second reads "already deleted" and skips: one deletion, one record', async () => {
    const held = watchDeletion('before');

    await raceHeld(held, runJob, runJob);

    expect(events).toEqual(['deletion']);
    await expectDeleted();
    const { rows } = await db.execute<{ count: number }>(sql`
      select count(*)::int as count from identity_audit
      where church_id = ${FILLED} and action = 'module_data_deleted'`);
    expect(rows[0]?.count).toBe(1);
  });
});
