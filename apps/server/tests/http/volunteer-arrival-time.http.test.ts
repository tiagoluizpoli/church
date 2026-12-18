import { randomUUID } from 'node:crypto';
import {
  ministryParticipation,
  ministrySchedulingSettings,
  shift,
} from '@church/db';
import {
  fromDate,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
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
import { inboxKinds } from '@/main/di/notification-kinds';
import { createFastify } from '@/main/fastify/setup';
import { VolunteerController } from '@/modules/core/api/controllers/volunteer-controller';
import { memberNotificationSchemas } from '@/modules/core/api/dtos/member-notification.dto';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import {
  VolunteerScheduleController,
  VolunteerSchedulingController,
} from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildEventTimeBlock,
  buildMinistryParticipation,
} from '@/seeds/builders/scheduling';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { createRequestAuthorityGuard } from '@/tests/test-support/request-authority';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { countStatements } from '@/tests/test-support/statement-count';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);

const SCHEDULE_URL = '/api/v1/volunteer/schedule';
const DASHBOARD_URL = '/api/v1/volunteer/dashboard';
let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const { volunteerHomeManager, volunteerManager } = createSchedulingManagers();
  const activeChurchResolver = new DbActiveChurchResolver({
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    membershipRepository: new DrizzleChurchMembershipRepository({ db }),
  });
  const controllers = [
    new VolunteerScheduleController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      volunteerManager,
      activeChurchResolver,
    }),
    new VolunteerController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      memberNotifications: memberNotificationSchemas({ inboxKinds }),
      volunteerHomeManager,
      activeChurchResolver,
    }),
    new VolunteerSchedulingController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      volunteerManager,
      activeChurchResolver,
    }),
  ];
  await app.register(
    async (instance) => {
      for (const controller of controllers) {
        instance.register(controller.registerRoutes.bind(controller), {
          prefix: controller.prefix,
        });
      }
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
  setTestClock({
    instant: parseInstant({ value: '2026-09-01T12:00:00.000Z' }),
  });
});
afterEach(() => {
  resetClock();
});

/** The value, which the seed always made. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected a seeded value');
  return value;
}

/** Sunday 13 September 2026, in UTC. */
const at = (time: string) => new Date(`2026-09-13T${time}:00.000Z`);

/** `HH:mm` UTC bounds. */
type Bounds = readonly [string, string];

interface ServeInput {
  /** The block's bounds. */
  block: Bounds;
  /** Its Shifts for the Ministry, in this order. */
  shifts: readonly Bounds[];
  ministryId?: string;
}

interface SetPrepInput {
  ministryId?: string;
  minutes: number;
}

interface ArrivalItem {
  assignmentId: string;
  arrivalTime: string | null;
}

/** A Volunteer in Ministry A of a Church, with an open September Cycle. */
async function seedWorld() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId } = base;
  const me = await seedVolunteerMembership({
    churchId,
    ministryId: ministryAId,
    name: 'Maria Souza Lima',
    email: 'maria-arrival@test.com',
    ministryAccessLevel: 'volunteer',
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: me.volunteer.userId,
    accessLevel: 'member',
  });
  getSession.mockResolvedValue({
    user: { id: me.volunteer.userId },
    session: { activeOrganizationId: churchId },
  } as never);
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'September 2026',
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2026-10-01T00:00:00.000Z'),
    state: 'open',
  });
  const roles = new Map<string, string>();

  /** One published Event for the Ministry, its block and its Shifts. */
  const serve = async ({
    block: [blockStart, blockEnd],
    shifts,
    ministryId = ministryAId,
  }: ServeInput) => {
    const graph = await createSchedulingPhase3EventGraph({
      churchId,
      ministryId,
      cycleId: cycle.id,
      title: `Culto ${randomUUID().slice(0, 8)}`,
      start: at(blockStart),
      end: at(blockEnd),
      status: 'scheduled',
    });
    await publish(graph.participation.id);
    const seeded = [];
    for (const [start, end] of shifts) {
      seeded.push(
        await seedShift({
          churchId,
          participationId: graph.participation.id,
          eventTimeBlockId: graph.eventTimeBlock.id,
          startTime: at(start),
          endTime: at(end),
          label: `${start}–${end}`,
        }),
      );
    }
    return { graph, shifts: seeded };
  };

  /** Assigns the Volunteer to a Shift, published. */
  const assignMe = async (shift: { id: string; participationId: string }) => {
    let roleId = roles.get(shift.participationId);
    if (!roleId) {
      const [row] = await db
        .select({ ministryId: ministryParticipation.ministryId })
        .from(ministryParticipation)
        .where(eq(ministryParticipation.id, shift.participationId));
      roleId = (
        await seedRole({
          churchId,
          ministryId: row?.ministryId as string,
          name: `Role ${randomUUID().slice(0, 8)}`,
        })
      ).id;
      roles.set(shift.participationId, roleId);
    }
    const requirement = await seedRequirement({
      churchId,
      participationId: shift.participationId,
      shiftId: shift.id,
      roleId,
      peopleNeeded: 2,
    });
    return await buildAssignment({
      db,
      churchId,
      participationId: shift.participationId,
      shiftId: shift.id,
      volunteerId: me.volunteer.id,
      roleId,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
  };

  const setPrep = async ({ ministryId = ministryAId, minutes }: SetPrepInput) =>
    db
      .update(ministrySchedulingSettings)
      .set({ prepMinutes: minutes })
      .where(eq(ministrySchedulingSettings.ministryId, ministryId));

  return { churchId, ministryAId, cycle, serve, assignMe, setPrep };
}

async function publish(participationId: string) {
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(eq(ministryParticipation.id, participationId));
}

const byAssignment = (items: readonly ArrivalItem[]) =>
  Object.fromEntries(
    items.map(({ assignmentId, arrivalTime }) => [assignmentId, arrivalTime]),
  );

/**
 * The arrival time of each given Assignment as each of the three answers
 * gives it, and what the two `next` fields carry.
 */
async function readArrivals(assignmentIds: readonly string[]) {
  const schedule = await app.inject({ method: 'GET', url: SCHEDULE_URL });
  const dashboard = await app.inject({ method: 'GET', url: DASHBOARD_URL });
  expect(schedule.statusCode).toBe(200);
  expect(dashboard.statusCode).toBe(200);
  const details: Record<string, string | null> = {};
  for (const id of assignmentIds) {
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/assignments/${id}`,
    });
    expect(detail.statusCode).toBe(200);
    details[id] = detail.json().arrivalTime;
  }
  const { assignments, next } = schedule.json();
  const { upcomingAssignments, nextAssignment } = dashboard.json();
  return {
    schedule: byAssignment(assignments),
    home: byAssignment(upcomingAssignments),
    detail: details,
    next: next && { [next.assignmentId]: next.arrivalTime },
    homeNext: nextAssignment && {
      [nextAssignment.assignmentId]: nextAssignment.arrivalTime,
    },
  };
}

/** Every answer gives each Assignment the same expected arrival. */
function expectEverywhere(
  read: Awaited<ReturnType<typeof readArrivals>>,
  expected: Record<string, string | null>,
) {
  expect(read.schedule).toEqual(expected);
  expect(read.home).toEqual(expected);
  expect(read.detail).toEqual(expected);
}

describe('arrivalTime on the Volunteer reads', () => {
  it('is null on every answer at Prep 0', async () => {
    const { serve, assignMe } = await seedWorld();
    const {
      shifts: [first],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    const mine = await assignMe(present(first));

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: null });
    expect(read.next).toEqual({ [mine.id]: null });
    expect(read.homeNext).toEqual({ [mine.id]: null });
  });

  it("is the first Shift's start minus Prep, and null on a later Shift", async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    const {
      shifts: [first, later],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [
        ['15:00', '17:00'],
        ['13:00', '15:00'],
      ],
    });
    // Seeded out of order: the earliest start decides, not the first seeded.
    const onLater = await assignMe(present(first));
    const onFirst = await assignMe(present(later));
    await setPrep({ minutes: 30 });

    const read = await readArrivals([onFirst.id, onLater.id]);

    expectEverywhere(read, {
      [onFirst.id]: '2026-09-13T12:30:00.000Z',
      [onLater.id]: null,
    });
    expect(read.next).toEqual({ [onFirst.id]: '2026-09-13T12:30:00.000Z' });
    expect(read.homeNext).toEqual({
      [onFirst.id]: '2026-09-13T12:30:00.000Z',
    });
  });

  it('gives both Shifts that tie for the earliest start an arrival', async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    const {
      shifts: [long, short],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [
        ['13:00', '17:00'],
        ['13:00', '14:00'],
        ['17:00', '19:00'],
      ],
    });
    const onLong = await assignMe(present(long));
    const onShort = await assignMe(present(short));
    await setPrep({ minutes: 45 });

    const read = await readArrivals([onLong.id, onShort.id]);

    expectEverywhere(read, {
      [onLong.id]: '2026-09-13T12:15:00.000Z',
      [onShort.id]: '2026-09-13T12:15:00.000Z',
    });
  });

  it("compares only the Ministry's Shifts of that participation and block", async () => {
    const { churchId, serve, assignMe, setPrep } = await seedWorld();
    const { graph, shifts } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['14:00', '16:00']],
    });
    // Another Ministry's earlier Shift in the same block.
    const other = await buildMinistry({
      db,
      id: randomUUID(),
      churchId,
      name: 'Mídia',
    });
    const otherParticipation = await buildMinistryParticipation({
      db,
      churchId,
      ministryId: other.id,
      eventId: graph.event.id,
      state: 'published',
      eventTimeBlockIds: [],
    });
    await seedShift({
      churchId,
      participationId: otherParticipation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: at('13:00'),
      endTime: at('14:00'),
      label: 'Mídia',
    });
    // The Ministry's own earlier Shift, in another block of the Event.
    const otherBlock = await buildEventTimeBlock({
      db,
      churchId,
      eventId: graph.event.id,
      start: fromDate({ date: at('13:00') }),
      end: fromDate({ date: at('20:00') }),
      label: 'Outro bloco',
    });
    await seedShift({
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: otherBlock.id,
      startTime: at('13:00'),
      endTime: at('14:00'),
      label: 'Outro bloco',
    });
    const mine = await assignMe(present(shifts[0]));
    await setPrep({ minutes: 30 });

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: '2026-09-13T13:30:00.000Z' });
  });

  it("counts from a Shift edited to start after its block's start", async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    const {
      shifts: [edited],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    const mine = await assignMe(present(edited));
    await db
      .update(shift)
      .set({ startTime: at('14:00') })
      .where(eq(shift.id, present(edited).id));
    await setPrep({ minutes: 30 });

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: '2026-09-13T13:30:00.000Z' });
  });

  it('follows a Prep change between two reads', async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    const {
      shifts: [first],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    const mine = await assignMe(present(first));
    await setPrep({ minutes: 30 });
    const before = await readArrivals([mine.id]);

    await setPrep({ minutes: 90 });
    const after = await readArrivals([mine.id]);
    await setPrep({ minutes: 0 });
    const cleared = await readArrivals([mine.id]);

    expectEverywhere(before, { [mine.id]: '2026-09-13T12:30:00.000Z' });
    expectEverywhere(after, { [mine.id]: '2026-09-13T11:30:00.000Z' });
    expectEverywhere(cleared, { [mine.id]: null });
  });

  it('may fall on the day before the Shift', async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    const {
      shifts: [early],
    } = await serve({
      block: ['00:15', '03:00'],
      shifts: [['00:15', '02:00']],
    });
    const mine = await assignMe(present(early));
    await setPrep({ minutes: 60 });

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: '2026-09-12T23:15:00.000Z' });
  });

  it('keeps the arrival on the Assignments a Stopping Ministry kept', async () => {
    const { serve, assignMe, setPrep, ministryAId } = await seedWorld();
    const {
      shifts: [first],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    const mine = await assignMe(present(first));
    await setPrep({ minutes: 30 });
    await db
      .update(ministrySchedulingSettings)
      .set({ stopRequestedAt: new Date('2026-08-30T00:00:00.000Z') })
      .where(eq(ministrySchedulingSettings.ministryId, ministryAId));

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: '2026-09-13T12:30:00.000Z' });
  });

  it("still lists an Assignment whose Ministry's settings row is missing, with no arrival", async () => {
    const { serve, assignMe, ministryAId } = await seedWorld();
    const {
      shifts: [first],
    } = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    const mine = await assignMe(present(first));
    // Nothing in the database keeps the row; the previous application can delete it.
    await db
      .delete(ministrySchedulingSettings)
      .where(eq(ministrySchedulingSettings.ministryId, ministryAId));

    const read = await readArrivals([mine.id]);

    expectEverywhere(read, { [mine.id]: null });
    expect(read.next).toEqual({ [mine.id]: null });
    expect(read.homeNext).toEqual({ [mine.id]: null });
  });

  it('costs no statement per Assignment on the list and Home reads', async () => {
    const { serve, assignMe, setPrep } = await seedWorld();
    await setPrep({ minutes: 30 });
    const one = await serve({
      block: ['13:00', '20:00'],
      shifts: [['13:00', '15:00']],
    });
    await assignMe(present(one.shifts[0]));
    const count = async (url: string) =>
      (await countStatements({ app, request: { method: 'GET', url } }))
        .statements;
    const small = [await count(SCHEDULE_URL), await count(DASHBOARD_URL)];

    for (const block of [
      ['16:00', '18:00'],
      ['18:00', '20:00'],
    ] as const) {
      const more = await serve({ block, shifts: [block] });
      await assignMe(present(more.shifts[0]));
    }
    const large = [await count(SCHEDULE_URL), await count(DASHBOARD_URL)];

    expect(large).toEqual(small);
  });
});
