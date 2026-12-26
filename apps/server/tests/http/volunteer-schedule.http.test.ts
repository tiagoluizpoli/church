import {
  assignment,
  event,
  eventTimeBlock,
  ministryParticipation,
  swapRequest,
} from '@church/db';
import { type Instant, now, resetClock, setTestClock } from '@lunalabs/time';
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

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SCHEDULE_URL = '/api/v1/volunteer/schedule';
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
});
afterEach(() => {
  resetClock();
});

function fromNow(offsetMs: number): Date {
  return new Date(Date.parse(now()) + offsetMs);
}

interface SeedCycleInput {
  churchId: string;
  name: string;
  startOffsetMs: number;
  endOffsetMs: number;
}

async function seedCycle({
  churchId,
  name,
  startOffsetMs,
  endOffsetMs,
}: SeedCycleInput) {
  return await createSchedulingPhase3Cycle({
    churchId,
    name,
    startDate: fromNow(startOffsetMs),
    endDate: fromNow(endOffsetMs),
    state: 'open',
  });
}

interface SeedPublishedShiftInput {
  churchId: string;
  ministryId: string;
  cycleId: string;
  title: string;
  startOffsetMs: number;
  endOffsetMs: number;
  published?: boolean;
}

async function seedShiftGraph(input: SeedPublishedShiftInput) {
  const { churchId, ministryId, cycleId, title, published = true } = input;
  const start = fromNow(input.startOffsetMs);
  const end = fromNow(input.endOffsetMs);
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId,
    title,
    start,
    end,
    status: 'scheduled',
  });
  if (published) {
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, graph.participation.id));
  }
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: start,
    endTime: end,
    label: title,
  });
  return { graph, shift };
}

async function seedWorld() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const me = await seedVolunteerMembership({
    churchId,
    ministryId,
    name: 'Maria Souza Lima',
    email: 'maria@test.com',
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
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const assignMe = async (
    seeded: Awaited<ReturnType<typeof seedShiftGraph>>,
    status: 'pending' | 'cancelled' = 'pending',
  ) => {
    const requirement = await seedRequirement({
      churchId,
      participationId: seeded.graph.participation.id,
      shiftId: seeded.shift.id,
      roleId: role.id,
      peopleNeeded: 2,
    });
    return await buildAssignment({
      db,
      churchId,
      participationId: seeded.graph.participation.id,
      shiftId: seeded.shift.id,
      volunteerId: me.volunteer.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status,
    });
  };
  return { churchId, ministryId, me, role, assignMe };
}

describe('GET /volunteer/schedule (database-backed)', () => {
  it('lists published in-progress and upcoming Assignments, drops finished and unpublished ones', async () => {
    const { churchId, ministryId, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -5 * DAY_MS,
      endOffsetMs: 25 * DAY_MS,
    });
    const common = { churchId, ministryId, cycleId: cycle.id };
    const running = await seedShiftGraph({
      ...common,
      title: 'Running',
      startOffsetMs: -HOUR_MS,
      endOffsetMs: HOUR_MS,
    });
    const upcoming = await seedShiftGraph({
      ...common,
      title: 'Upcoming',
      startOffsetMs: 2 * DAY_MS,
      endOffsetMs: 2 * DAY_MS + HOUR_MS,
    });
    const finished = await seedShiftGraph({
      ...common,
      title: 'Finished',
      startOffsetMs: -2 * DAY_MS,
      endOffsetMs: -2 * DAY_MS + HOUR_MS,
    });
    const unpublished = await seedShiftGraph({
      ...common,
      title: 'Unpublished',
      startOffsetMs: 3 * DAY_MS,
      endOffsetMs: 3 * DAY_MS + HOUR_MS,
      published: false,
    });
    const runningAssignment = await assignMe(running);
    const upcomingAssignment = await assignMe(upcoming);
    await assignMe(finished);
    await assignMe(unpublished, 'pending');

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(response.statusCode).toBe(200);
    const { assignments } = response.json();
    expect(
      assignments.map((a: { assignmentId: string }) => a.assignmentId),
    ).toEqual([runningAssignment.id, upcomingAssignment.id]);
  });

  it('flags only an open request on a Shift that has not started', async () => {
    const { churchId, ministryId, me, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -5 * DAY_MS,
      endOffsetMs: 25 * DAY_MS,
    });
    const common = { churchId, ministryId, cycleId: cycle.id };
    const [running, requested, plain, withdrawn] = [
      await seedShiftGraph({
        ...common,
        title: 'Running',
        startOffsetMs: -HOUR_MS,
        endOffsetMs: HOUR_MS,
      }),
      await seedShiftGraph({
        ...common,
        title: 'Requested',
        startOffsetMs: 2 * DAY_MS,
        endOffsetMs: 2 * DAY_MS + HOUR_MS,
      }),
      await seedShiftGraph({
        ...common,
        title: 'Plain',
        startOffsetMs: 3 * DAY_MS,
        endOffsetMs: 3 * DAY_MS + HOUR_MS,
      }),
      await seedShiftGraph({
        ...common,
        title: 'Withdrawn',
        startOffsetMs: 4 * DAY_MS,
        endOffsetMs: 4 * DAY_MS + HOUR_MS,
      }),
    ];
    const rows = [
      [await assignMe(running), 'open'],
      [await assignMe(requested), 'open'],
      [await assignMe(plain), null],
      [await assignMe(withdrawn), 'withdrawn'],
    ] as const;
    for (const [assignment, status] of rows) {
      if (!status) continue;
      await db.insert(swapRequest).values({
        churchId,
        assignmentId: assignment.id,
        status,
        raisedBy: me.volunteer.userId,
      });
    }

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(
      response
        .json()
        .assignments.map(
          (a: { eventTitle: string; swapRequested: boolean }) => [
            a.eventTitle,
            a.swapRequested,
          ],
        ),
    ).toEqual([
      ['Running', false],
      ['Requested', true],
      ['Plain', false],
      ['Withdrawn', false],
    ]);
  });

  it('counts upcoming, this-month (Church Timezone) and open-swap Assignments', async () => {
    // Mid-March; Church A is America/Sao_Paulo (UTC-3).
    setTestClock({ instant: '2030-03-15T12:00:00.000Z' as Instant });
    const { churchId, ministryId, me, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -20 * DAY_MS,
      endOffsetMs: 40 * DAY_MS,
    });
    const common = { churchId, ministryId, cycleId: cycle.id };
    const atUtc = (iso: string) => Date.parse(iso) - Date.parse(now());
    const shifts = [
      ['Running', -HOUR_MS],
      ['Swapped', 5 * DAY_MS],
      // 2030-03-31 22:00 in São Paulo: still March there.
      ['Last March evening', atUtc('2030-04-01T01:00:00.000Z')],
      // 2030-04-01 01:00 in São Paulo.
      ['First April night', atUtc('2030-04-01T04:00:00.000Z')],
      ['Finished', -2 * DAY_MS],
    ] as const;
    const assignmentIds = new Map<string, string>();
    for (const [title, startOffsetMs] of shifts) {
      const assignment = await assignMe(
        await seedShiftGraph({
          ...common,
          title,
          startOffsetMs,
          endOffsetMs: startOffsetMs + 2 * HOUR_MS,
        }),
      );
      assignmentIds.set(title, assignment.id);
    }
    // The finished one's open request is outside the list, so it is not counted.
    for (const title of ['Swapped', 'Finished']) {
      await db.insert(swapRequest).values({
        churchId,
        assignmentId: assignmentIds.get(title) as string,
        status: 'open',
        raisedBy: me.volunteer.userId,
      });
    }

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(response.statusCode).toBe(200);
    expect(response.json().counts).toEqual({
      upcoming: 4,
      thisMonth: 3,
      openSwaps: 1,
    });
  });

  it('filters the list by Event title, Church-Timezone month and Ministry; counts, next and options ignore them', async () => {
    setTestClock({ instant: '2030-03-15T12:00:00.000Z' as Instant });
    const { churchId, ministryId, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -20 * DAY_MS,
      endOffsetMs: 40 * DAY_MS,
    });
    const atUtc = (iso: string) => Date.parse(iso) - Date.parse(now());
    const shifts = [
      ['Culto de domingo', DAY_MS],
      // 2030-03-31 22:00 in São Paulo: still March there.
      ['Culto de quarta', atUtc('2030-04-01T01:00:00.000Z')],
      ['Conferência', 20 * DAY_MS],
    ] as const;
    for (const [title, startOffsetMs] of shifts) {
      await assignMe(
        await seedShiftGraph({
          churchId,
          ministryId,
          cycleId: cycle.id,
          title,
          startOffsetMs,
          endOffsetMs: startOffsetMs + 2 * HOUR_MS,
        }),
      );
    }
    const titles = async (query: string) => {
      const response = await app.inject({
        method: 'GET',
        url: `${SCHEDULE_URL}?${query}`,
      });
      expect(response.statusCode).toBe(200);
      return response.json() as {
        assignments: { eventTitle: string }[];
        next: { eventTitle: string } | null;
        counts: { upcoming: number };
        options: { months: string[]; ministries: { id: string }[] };
      };
    };

    const searched = await titles('search=%20CULTO%20');
    expect(searched.assignments.map((a) => a.eventTitle)).toEqual([
      'Culto de domingo',
      'Culto de quarta',
    ]);
    for (const search of ['conferencia', 'Conf%C3%A9rencia']) {
      const unaccented = await titles(`search=${search}`);
      expect(unaccented.assignments.map((a) => a.eventTitle)).toEqual([
        'Conferência',
      ]);
    }
    const april = await titles('month=2030-04');
    expect(april.assignments.map((a) => a.eventTitle)).toEqual(['Conferência']);
    expect(april.next?.eventTitle).toBe('Culto de domingo');
    expect(april.counts.upcoming).toBe(3);
    expect(april.options.months).toEqual(['2030-03', '2030-04']);
    expect(april.options.ministries.map((x) => x.id)).toEqual([ministryId]);
    expect(
      (await titles(`ministryId=${ministryId}&month=2030-03&search=quarta`))
        .assignments,
    ).toHaveLength(1);
    expect(
      (await titles('ministryId=00000000-0000-4000-8000-000000000000'))
        .assignments,
    ).toEqual([]);

    const malformed = await app.inject({
      method: 'GET',
      url: `${SCHEDULE_URL}?month=2030-13`,
    });
    expect(malformed.statusCode).toBe(422);
  });

  it('lists a published Schedule the caller has no Assignment in, and drops a past Cycle', async () => {
    const { churchId, ministryId } = await seedWorld();
    const current = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -5 * DAY_MS,
      endOffsetMs: 25 * DAY_MS,
    });
    const past = await seedCycle({
      churchId,
      name: 'Past',
      startOffsetMs: -40 * DAY_MS,
      endOffsetMs: -10 * DAY_MS,
    });
    await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: current.id,
      title: 'Current event',
      startOffsetMs: DAY_MS,
      endOffsetMs: DAY_MS + HOUR_MS,
    });
    await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: past.id,
      title: 'Past event',
      startOffsetMs: -20 * DAY_MS,
      endOffsetMs: -20 * DAY_MS + HOUR_MS,
    });

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(response.statusCode).toBe(200);
    expect(response.json().assignments).toEqual([]);
    expect(response.json().schedules).toEqual([
      {
        ministryId,
        ministryName: 'Scheduling Ministry A',
        cycleId: current.id,
        cycleName: 'Current',
      },
    ]);
  });

  it('is 401 without a session', async () => {
    await seedWorld();
    getSession.mockResolvedValue(null);
    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });
    expect(response.statusCode).toBe(401);
  });
});

describe('GET /volunteer/ministries/:ministryId/schedule (database-backed)', () => {
  it('is 404 for a Ministry the caller is not a member of', async () => {
    const { churchId } = await seedWorld();
    const otherMinistry = await buildMinistry({
      db,
      churchId,
      name: 'Other Ministry',
    });
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${otherMinistry.id}/schedule?cycleId=${cycle.id}`,
    });
    expect(response.statusCode).toBe(404);
  });

  it('answers published:false while the Ministry has no published Schedule in the Cycle', async () => {
    const { churchId, ministryId } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: cycle.id,
      title: 'Draft',
      startOffsetMs: DAY_MS,
      endOffsetMs: DAY_MS + HOUR_MS,
      published: false,
    });
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycle.id}`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      published: false,
      cycleId: cycle.id,
      events: [],
    });
  });

  it('returns one row group per Shift when published', async () => {
    const { churchId, ministryId, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    const seeded = await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: cycle.id,
      title: 'Morning',
      startOffsetMs: DAY_MS,
      endOffsetMs: DAY_MS + HOUR_MS,
    });
    await assignMe(seeded);
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycle.id}`,
    });
    expect(response.statusCode).toBe(200);
    const [event] = response.json().events;
    expect(event.rows).toHaveLength(2);
    expect(event.rows[0]).toMatchObject({
      shiftId: seeded.shift.id,
      shiftLabel: 'Morning',
      volunteerDisplayName: 'Maria Souza Lima',
      isYou: true,
      assignmentId: expect.any(String),
    });
    expect(event.rows[1]).toMatchObject({ isYou: false });
    expect(event.rows[1]).not.toHaveProperty('assignmentId');
  });
});

interface NamedScheduleRow {
  volunteerDisplayName?: string | null;
}

interface SeedTwoPlacesInput {
  /** When the Shift starts, from now; negative for one already over. */
  shiftStartOffsetMs?: number;
}

describe('Volunteer reads of a place whose Person deleted their account', () => {
  async function seedTwoPlaces({
    shiftStartOffsetMs = DAY_MS,
  }: SeedTwoPlacesInput = {}) {
    const world = await seedWorld();
    const { churchId, ministryId, role } = world;
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -5 * DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    const seeded = await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: cycle.id,
      title: 'Morning',
      startOffsetMs: shiftStartOffsetMs,
      endOffsetMs: shiftStartOffsetMs + HOUR_MS,
    });
    const mine = await world.assignMe(seeded);
    const joao = await seedVolunteerMembership({
      churchId,
      ministryId,
      name: 'Joao Pereira',
      email: 'joao@test.com',
      ministryAccessLevel: 'volunteer',
    });
    const theirs = await buildAssignment({
      db,
      churchId,
      participationId: seeded.graph.participation.id,
      shiftId: seeded.shift.id,
      volunteerId: joao.volunteer.id,
      roleId: role.id,
      shiftRequirementId: mine.shiftRequirementId,
      status: 'pending',
    });
    const emptyTheirLink = () =>
      db
        .update(assignment)
        .set({ volunteerId: null })
        .where(eq(assignment.id, theirs.id));
    return { ...world, cycle, mine, theirs, emptyTheirLink };
  }

  it.each([
    ['an upcoming', DAY_MS],
    ['a past', -2 * DAY_MS],
  ] as const)('keeps the place filled and unnamed in the Ministry schedule of %s Shift, with the same rows and order', async (_when, shiftStartOffsetMs) => {
    const { ministryId, cycle, emptyTheirLink } = await seedTwoPlaces({
      shiftStartOffsetMs,
    });
    const url = `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycle.id}`;
    const before = (await app.inject({ method: 'GET', url })).json();

    await emptyTheirLink();
    const after = (await app.inject({ method: 'GET', url })).json();

    const [event] = before.events;
    const names = event.rows.map(
      (row: NamedScheduleRow) => row.volunteerDisplayName,
    );
    expect(names).toEqual(['Joao Pereira', 'Maria Souza Lima']);
    expect(after).toEqual({
      ...before,
      events: [
        {
          ...event,
          rows: [
            { ...event.rows[0], volunteerDisplayName: null },
            event.rows[1],
          ],
        },
      ],
    });
  });

  it('keeps the place in the Assignment roster, unnamed', async () => {
    const { mine, emptyTheirLink } = await seedTwoPlaces();
    const url = `/api/v1/volunteer/assignments/${mine.id}`;
    const before = (await app.inject({ method: 'GET', url })).json();

    await emptyTheirLink();
    const after = (await app.inject({ method: 'GET', url })).json();

    const unnamed = JSON.parse(
      JSON.stringify(before.roster).replace(
        '"name":"Joao Pereira"',
        '"name":null',
      ),
    );
    expect(JSON.stringify(before.roster)).toContain('Joao Pereira');
    expect(after).toEqual({ ...before, roster: unnamed });
  });

  it("never opens a deleted account's place as the caller's own", async () => {
    const { theirs, emptyTheirLink } = await seedTwoPlaces();
    const url = `/api/v1/volunteer/assignments/${theirs.id}`;
    const before = await app.inject({ method: 'GET', url });

    await emptyTheirLink();
    const after = await app.inject({ method: 'GET', url });

    // Anyone else's Assignment is hidden as not found, and stays so once unnamed.
    expect(before.statusCode).toBe(404);
    expect(after.statusCode).toBe(404);
    expect(after.json().error).toBe(before.json().error);
  });
});

describe('Volunteer reads after an admin cancellation', () => {
  /**
   * Live, a cancelled Event and a scheduled Event whose block is cancelled.
   * Cancellation cancels active Assignments; a cancelled one stays cancelled,
   * so only the Event or block status can hide it.
   */
  async function seedCancelled() {
    const world = await seedWorld();
    const { churchId, ministryId, assignMe } = world;
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    const common = { churchId, ministryId, cycleId: cycle.id };
    const live = await seedShiftGraph({
      ...common,
      title: 'Live',
      startOffsetMs: DAY_MS,
      endOffsetMs: DAY_MS + HOUR_MS,
    });
    const cancelledEvent = await seedShiftGraph({
      ...common,
      title: 'Cancelled Event',
      startOffsetMs: 2 * DAY_MS,
      endOffsetMs: 2 * DAY_MS + HOUR_MS,
    });
    const cancelledBlock = await seedShiftGraph({
      ...common,
      title: 'Cancelled Block',
      startOffsetMs: 3 * DAY_MS,
      endOffsetMs: 3 * DAY_MS + HOUR_MS,
    });
    const liveAssignment = await assignMe(live);
    const inEvent = await assignMe(cancelledEvent, 'cancelled');
    const inBlock = await assignMe(cancelledBlock, 'cancelled');
    await db
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.id, cancelledEvent.graph.event.id));
    await db
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(eq(eventTimeBlock.id, cancelledBlock.graph.eventTimeBlock.id));
    /** Sets the hidden flag of the cancelled Event and of the cancelled block. */
    const setHidden = async (isHidden: boolean) => {
      await db
        .update(event)
        .set({ isHidden })
        .where(eq(event.id, cancelledEvent.graph.event.id));
      await db
        .update(eventTimeBlock)
        .set({ isHidden })
        .where(eq(eventTimeBlock.id, cancelledBlock.graph.eventTimeBlock.id));
    };
    return {
      ...world,
      cycle,
      live,
      liveAssignment,
      inEvent,
      inBlock,
      setHidden,
    };
  }

  it('leaves hidden scopes out of My schedule and brings them back as cancelled', async () => {
    const { liveAssignment, inEvent, inBlock, setHidden } =
      await seedCancelled();
    const mine = async () => {
      const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });
      expect(response.statusCode).toBe(200);
      return response
        .json()
        .assignments.map((a: { assignmentId: string; cancelled: boolean }) => [
          a.assignmentId,
          a.cancelled,
        ]);
    };

    await setHidden(true);
    expect(await mine()).toEqual([[liveAssignment.id, false]]);

    await setHidden(false);
    expect(await mine()).toEqual([
      [liveAssignment.id, false],
      [inEvent.id, true],
      [inBlock.id, true],
    ]);
  });

  it('lists cancelled Events and blocks in My schedule, marked, before their Shift starts', async () => {
    const { liveAssignment, inEvent, inBlock } = await seedCancelled();

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(response.statusCode).toBe(200);
    const { assignments, counts, next } = response.json();
    expect(
      assignments.map((a: { assignmentId: string; cancelled: boolean }) => [
        a.assignmentId,
        a.cancelled,
      ]),
    ).toEqual([
      [liveAssignment.id, false],
      [inEvent.id, true],
      [inBlock.id, true],
    ]);
    expect(counts.upcoming).toBe(1);
    expect(next.assignmentId).toBe(liveAssignment.id);
  });

  it('never names a cancelled Assignment as the next one', async () => {
    const { inEvent, liveAssignment } = await seedCancelled();
    await db.delete(assignment).where(eq(assignment.id, liveAssignment.id));

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    const { assignments, counts, next } = response.json();
    expect(assignments[0].assignmentId).toBe(inEvent.id);
    expect(counts).toEqual({ upcoming: 0, thisMonth: 0, openSwaps: 0 });
    expect(next).toBeNull();
  });

  it('drops them from My schedule once their Shift would have started', async () => {
    const { liveAssignment, inBlock } = await seedCancelled();
    // Past the cancelled Event's start, before the cancelled block's.
    setTestClock({
      instant: fromNow(2 * DAY_MS + HOUR_MS / 2).toISOString() as Instant,
    });

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(
      response
        .json()
        .assignments.map((a: { assignmentId: string }) => a.assignmentId),
    ).toEqual([inBlock.id]);
    expect(response.body).not.toContain(liveAssignment.id);
  });

  interface ScheduleEventBody {
    title: string;
    cancelled: boolean;
    assignmentCount: number;
    rows: {
      shiftId: string;
      cancelled: boolean;
      volunteerDisplayName?: string;
    }[];
  }

  async function ministryEvents({
    ministryId,
    cycleId,
  }: {
    ministryId: string;
    cycleId: string;
  }) {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycleId}`,
    });
    expect(response.statusCode).toBe(200);
    const events: ScheduleEventBody[] = response.json().events;
    return events
      .map((item) => ({
        title: item.title,
        cancelled: item.cancelled,
        assignmentCount: item.assignmentCount,
        rows: item.rows.map((row) => [
          row.cancelled,
          row.volunteerDisplayName ?? null,
        ]),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  it('shows cancelled Events and blocks in the Ministry schedule, marked, before they start', async () => {
    const { ministryId, cycle } = await seedCancelled();

    const events = await ministryEvents({ ministryId, cycleId: cycle.id });

    const rows = (cancelled: boolean) => [
      [cancelled, 'Maria Souza Lima'],
      [cancelled, null],
    ];
    expect(events).toEqual([
      {
        title: 'Cancelled Block',
        cancelled: false,
        assignmentCount: 1,
        rows: rows(true),
      },
      {
        title: 'Cancelled Event',
        cancelled: true,
        assignmentCount: 1,
        rows: rows(true),
      },
      {
        title: 'Live',
        cancelled: false,
        assignmentCount: 1,
        rows: rows(false),
      },
    ]);
  });

  it('leaves hidden scopes out of the Ministry schedule and brings them back as cancelled', async () => {
    const { ministryId, cycle, setHidden } = await seedCancelled();
    const read = async () => {
      const events = await ministryEvents({ ministryId, cycleId: cycle.id });
      return events.map(({ title, cancelled, assignmentCount, rows }) => [
        title,
        cancelled,
        assignmentCount,
        rows.length,
      ]);
    };

    await setHidden(true);
    // The live Event of the hidden block stays, without that block's rows.
    expect(await read()).toEqual([
      ['Cancelled Block', false, 0, 0],
      ['Live', false, 1, 2],
    ]);

    await setHidden(false);
    expect(await read()).toEqual([
      ['Cancelled Block', false, 1, 2],
      ['Cancelled Event', true, 1, 2],
      ['Live', false, 1, 2],
    ]);
  });

  it('drops them from the Ministry schedule once they would have started', async () => {
    const { ministryId, cycle } = await seedCancelled();
    setTestClock({
      instant: fromNow(3 * DAY_MS + HOUR_MS / 2).toISOString() as Instant,
    });

    const events = await ministryEvents({ ministryId, cycleId: cycle.id });

    // The live Event stays; the one whose block was cancelled keeps no rows.
    expect(events.map(({ title, rows }) => [title, rows.length])).toEqual([
      ['Cancelled Block', 0],
      ['Live', 2],
    ]);
  });

  it('keeps the live sibling block of the same Event when one block is cancelled', async () => {
    const { churchId, ministryId, assignMe } = await seedWorld();
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -DAY_MS,
      endOffsetMs: 20 * DAY_MS,
    });
    const first = await seedShiftGraph({
      churchId,
      ministryId,
      cycleId: cycle.id,
      title: 'Two blocks',
      startOffsetMs: DAY_MS,
      endOffsetMs: DAY_MS + HOUR_MS,
    });
    const siblingStart = fromNow(DAY_MS + HOUR_MS);
    const siblingEnd = fromNow(DAY_MS + 2 * HOUR_MS);
    const siblingBlock = await buildEventTimeBlock({
      db,
      churchId,
      eventId: first.graph.event.id,
      start: siblingStart.toISOString() as Instant,
      end: siblingEnd.toISOString() as Instant,
      label: 'Sibling',
    });
    const sibling = {
      graph: first.graph,
      shift: await seedShift({
        churchId,
        participationId: first.graph.participation.id,
        eventTimeBlockId: siblingBlock.id,
        startTime: siblingStart,
        endTime: siblingEnd,
        label: 'Sibling',
      }),
    };
    const inCancelled = await assignMe(first);
    const inSibling = await assignMe(sibling);
    await db
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(eq(eventTimeBlock.id, first.graph.eventTimeBlock.id));

    const mine = await app.inject({ method: 'GET', url: SCHEDULE_URL });
    const ministry = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycle.id}`,
    });
    const detail = (id: string) =>
      app.inject({ method: 'GET', url: `/api/v1/volunteer/assignments/${id}` });

    expect(
      mine
        .json()
        .assignments.map((a: { assignmentId: string; cancelled: boolean }) => [
          a.assignmentId,
          a.cancelled,
        ]),
    ).toEqual([
      [inCancelled.id, true],
      [inSibling.id, false],
    ]);
    const rowMarks = ministry
      .json()
      .events.flatMap(
        (item: { rows: { shiftId: string; cancelled: boolean }[] }) =>
          item.rows.map(({ shiftId, cancelled }) => [shiftId, cancelled]),
      );
    expect(rowMarks).toContainEqual([sibling.shift.id, false]);
    expect(rowMarks).toContainEqual([first.shift.id, true]);
    expect(rowMarks).not.toContainEqual([first.shift.id, false]);
    expect((await detail(inSibling.id)).statusCode).toBe(200);
    expect((await detail(inCancelled.id)).statusCode).toBe(404);
  });

  it('answers the stale-link 404 for an Assignment in a cancelled Event or block', async () => {
    const { liveAssignment, inEvent, inBlock } = await seedCancelled();
    const get = (id: string) =>
      app.inject({ method: 'GET', url: `/api/v1/volunteer/assignments/${id}` });

    expect((await get(liveAssignment.id)).statusCode).toBe(200);
    expect((await get(inEvent.id)).statusCode).toBe(404);
    expect((await get(inBlock.id)).statusCode).toBe(404);
  });
});

describe('Cancelled work that Volunteer reads leave out', () => {
  /**
   * `Live` is tomorrow. `Gone` was cancelled and its Shift has started.
   * `Left` is a live Event whose Assignment was cancelled on its own, and
   * `Transferred` a cancelled Event holding one a Volunteer Transfer had
   * already cancelled: both carry no Event or block cancellation of their own.
   */
  async function seedLeftOut() {
    const world = await seedWorld();
    const { churchId, ministryId, assignMe } = world;
    const cycle = await seedCycle({
      churchId,
      name: 'Current',
      startOffsetMs: -5 * DAY_MS,
      endOffsetMs: 25 * DAY_MS,
    });
    const common = { churchId, ministryId, cycleId: cycle.id };
    const seed = (title: string, startOffsetMs: number) =>
      seedShiftGraph({
        ...common,
        title,
        startOffsetMs,
        endOffsetMs: startOffsetMs + 2 * HOUR_MS,
      });
    const gone = await seed('Gone', -HOUR_MS);
    const live = await seed('Live', DAY_MS);
    const left = await seed('Left', 2 * DAY_MS);
    const transferred = await seed('Transferred', 3 * DAY_MS);
    await assignMe(gone, 'cancelled');
    const liveAssignment = await assignMe(live);
    await assignMe(left, 'cancelled');
    const moved = await assignMe(transferred, 'cancelled');
    await db
      .update(assignment)
      .set({ reason: 'Volunteer Transfer test' })
      .where(eq(assignment.id, moved.id));
    for (const { graph } of [gone, transferred]) {
      await db
        .update(event)
        .set({ status: 'cancelled' })
        .where(eq(event.id, graph.event.id));
    }
    return { ...world, cycle, live, liveAssignment };
  }

  it('lists only the live Assignment in My schedule, counts and next', async () => {
    const { liveAssignment } = await seedLeftOut();

    const response = await app.inject({ method: 'GET', url: SCHEDULE_URL });

    expect(response.statusCode).toBe(200);
    const { assignments, counts, next } = response.json();
    expect(
      assignments.map((a: { assignmentId: string }) => a.assignmentId),
    ).toEqual([liveAssignment.id]);
    expect(counts.upcoming).toBe(1);
    expect(next.assignmentId).toBe(liveAssignment.id);
  });

  it('drops a started cancelled Event from the Ministry schedule and names nobody who left', async () => {
    const { ministryId, cycle } = await seedLeftOut();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${ministryId}/schedule?cycleId=${cycle.id}`,
    });

    expect(response.statusCode).toBe(200);
    const events: {
      title: string;
      rows: { volunteerDisplayName?: string }[];
    }[] = response.json().events;
    expect(events.map(({ title }) => title)).not.toContain('Gone');
    expect(
      events
        .filter(({ title }) => title !== 'Live')
        .flatMap(({ rows }) => rows)
        .filter((row) => row.volunteerDisplayName),
    ).toEqual([]);
  });

  it('keeps cancelled work out of the Volunteer dashboard', async () => {
    const { liveAssignment } = await seedLeftOut();

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/volunteer/dashboard',
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toContain(liveAssignment.id);
    expect(response.json().nextAssignment.eventTitle).toBe('Live');
    expect(response.body).not.toContain('Transferred');
  });
});
