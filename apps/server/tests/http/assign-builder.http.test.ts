import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import { assignment, event, eventTimeBlock } from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import type { CycleBuilderResponse } from '@/modules/scheduling/api/dtos/cycle-builder.dto';
import { DbSchedulingAuthority } from '@/modules/scheduling/application/db-scheduling-authority';
import { DrizzleSchedulingMinistryRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-ministry.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry, buildTeam } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildEventTimeBlock,
} from '@/seeds/builders/scheduling';
import {
  buildTeamMembership,
  buildVolunteerWithMembership,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { AssignControllers } from '@/tests/test-support/assign-controllers';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { compareStatementCounts } from '@/tests/test-support/statement-count';
import {
  FOREIGN_IMAGE,
  photoKeyOf,
  photoUrlOf,
  setAccountImage,
} from '@/tests/test-support/stored-account-image';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);
let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const managers = createSchedulingManagers();
  const authorityManager = new DbAuthorityManager({
    permissionCatalog,
    actorRepository,
    scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
    ministryRepository,
  });
  const controller = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...managers.participationModules,
    assignmentManager: managers.assignmentManager,
    activeChurchResolver: new DbActiveChurchResolver({
      actorRepository,
      membershipRepository: new DrizzleChurchMembershipRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork,
    }),
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    schedulingAuthority: new DbSchedulingAuthority({
      ministryRepository: new DrizzleSchedulingMinistryRepository({ db }),
      authorityManager,
    }),
    config: appConfig,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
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

describe('builder read', () => {
  it('returns the same full board to a Ministry leader and an admin without a Volunteer profile', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2026-08-31T00:00:00Z'),
      state: 'open',
    });
    await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday',
      start: new Date('2026-08-02T09:00:00Z'),
      end: new Date('2026-08-02T11:00:00Z'),
      status: 'scheduled',
    });
    const leader = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Leader',
      email: `${randomUUID()}@test.com`,
      roleIds: [],
      ministryAccessLevel: 'leader',
    });
    await buildChurchMembership({
      db,
      churchId: seed.churchAId,
      userId: leader.user.id,
      accessLevel: 'member',
    });
    const admin = await buildUser({
      db,
      id: randomUUID(),
      name: 'Admin',
      email: `${randomUUID()}@test.com`,
    });
    await buildChurchMembership({
      db,
      churchId: seed.churchAId,
      userId: admin.id,
      accessLevel: 'admin',
    });
    const url = `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`;
    const read = async (userId: string) => {
      getSession.mockResolvedValue({
        user: { id: userId },
        session: { activeOrganizationId: seed.churchAId },
      } as never);
      return app.inject({ method: 'GET', url });
    };
    const leaderResponse = await read(leader.user.id);
    const adminResponse = await read(admin.id);
    expect(leaderResponse.statusCode).toBe(200);
    expect(adminResponse.statusCode).toBe(200);
    expect(adminResponse.json()).toEqual(leaderResponse.json());
    expect(leaderResponse.json()).toMatchObject({
      cycle: {
        id: cycle.id,
        name: 'August',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
      },
      events: [
        { event: { title: 'Sunday' }, eventTimeBlocks: expect.any(Array) },
      ],
      roles: [],
    });
  });

  it('keeps a cancelled EventTimeBlock visible to the leader as cancelled, beside its live sibling', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2026-08-31T00:00:00Z'),
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday',
      start: new Date('2026-08-02T09:00:00Z'),
      end: new Date('2026-08-02T11:00:00Z'),
      status: 'scheduled',
    });
    const sibling = await buildEventTimeBlock({
      db,
      churchId: seed.churchAId,
      eventId: graph.event.id,
      start: parseInstant({ value: '2026-08-02T09:00:00Z' }),
      end: parseInstant({ value: '2026-08-02T11:00:00Z' }),
      label: 'Sibling',
    });
    await db
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(eq(eventTimeBlock.id, graph.eventTimeBlock.id));
    const leader = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Leader',
      email: `${randomUUID()}@test.com`,
      roleIds: [],
      ministryAccessLevel: 'leader',
    });
    await buildChurchMembership({
      db,
      churchId: seed.churchAId,
      userId: leader.user.id,
      accessLevel: 'member',
    });
    getSession.mockResolvedValue({
      user: { id: leader.user.id },
      session: { activeOrganizationId: seed.churchAId },
    } as never);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`,
    });

    expect(response.statusCode).toBe(200);
    const [{ eventTimeBlocks }] = response.json().events;
    expect(
      Object.fromEntries(
        eventTimeBlocks.map(
          ({
            eventTimeBlock: b,
          }: {
            eventTimeBlock: { id: string; status: string };
          }) => [b.id, b.status],
        ),
      ),
    ).toEqual({
      [graph.eventTimeBlock.id]: 'cancelled',
      [sibling.id]: 'active',
    });
  });

  /** A live Event, a cancelled Event, and a scheduled one with a cancelled block. */
  async function seedCancelledBoard() {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2026-08-31T00:00:00Z'),
      state: 'open',
    });
    const graphOn = (title: string, day: string) =>
      createSchedulingPhase3EventGraph({
        churchId: seed.churchAId,
        cycleId: cycle.id,
        ministryId: seed.ministryAId,
        title,
        start: new Date(`${day}T09:00:00Z`),
        end: new Date(`${day}T11:00:00Z`),
        status: 'scheduled',
      });
    const live = await graphOn('Live', '2026-08-02');
    const cancelledEvent = await graphOn('Cancelled Event', '2026-08-09');
    const cancelledBlock = await graphOn('Cancelled Block', '2026-08-16');
    const sibling = await buildEventTimeBlock({
      db,
      churchId: seed.churchAId,
      eventId: cancelledBlock.event.id,
      start: parseInstant({ value: '2026-08-16T11:00:00Z' }),
      end: parseInstant({ value: '2026-08-16T12:00:00Z' }),
      label: 'Sibling',
    });
    await db
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.id, cancelledEvent.event.id));
    await db
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(eq(eventTimeBlock.id, cancelledBlock.eventTimeBlock.id));
    const leader = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Leader',
      email: `${randomUUID()}@test.com`,
      roleIds: [],
      ministryAccessLevel: 'leader',
    });
    await buildChurchMembership({
      db,
      churchId: seed.churchAId,
      userId: leader.user.id,
      accessLevel: 'member',
    });
    getSession.mockResolvedValue({
      user: { id: leader.user.id },
      session: { activeOrganizationId: seed.churchAId },
    } as never);
    /** Event title → its blocks as `[id, cancelled]`, in block order. */
    const readBoard = async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`,
      });
      expect(response.statusCode).toBe(200);
      const events: {
        event: { title: string };
        eventTimeBlocks: {
          eventTimeBlock: { id: string };
          cancelled: boolean;
        }[];
      }[] = response.json().events;
      return Object.fromEntries(
        events.map((item) => [
          item.event.title,
          item.eventTimeBlocks.map((b) => [b.eventTimeBlock.id, b.cancelled]),
        ]),
      );
    };
    return { live, cancelledEvent, cancelledBlock, sibling, readBoard };
  }

  it('marks the blocks of a cancelled Event and a cancelled block as cancelled', async () => {
    const { live, cancelledEvent, cancelledBlock, sibling, readBoard } =
      await seedCancelledBoard();

    expect(await readBoard()).toEqual({
      Live: [[live.eventTimeBlock.id, false]],
      'Cancelled Event': [[cancelledEvent.eventTimeBlock.id, true]],
      'Cancelled Block': [
        [cancelledBlock.eventTimeBlock.id, true],
        [sibling.id, false],
      ],
    });
  });

  it('leaves hidden scopes out and brings them back marked cancelled', async () => {
    const { live, cancelledEvent, cancelledBlock, sibling, readBoard } =
      await seedCancelledBoard();
    const setHidden = async (isHidden: boolean) => {
      await db
        .update(event)
        .set({ isHidden })
        .where(eq(event.id, cancelledEvent.event.id));
      await db
        .update(eventTimeBlock)
        .set({ isHidden })
        .where(eq(eventTimeBlock.id, cancelledBlock.eventTimeBlock.id));
    };

    await setHidden(true);
    expect(await readBoard()).toEqual({
      Live: [[live.eventTimeBlock.id, false]],
      'Cancelled Block': [[sibling.id, false]],
    });

    await setHidden(false);
    expect(await readBoard()).toEqual({
      Live: [[live.eventTimeBlock.id, false]],
      'Cancelled Event': [[cancelledEvent.eventTimeBlock.id, true]],
      'Cancelled Block': [
        [cancelledBlock.eventTimeBlock.id, true],
        [sibling.id, false],
      ],
    });
  });

  it('keeps a place whose Person deleted their account filled, unnamed, in the same order and counts', async () => {
    const seed = await seedSchedulingPhase3Base();
    getSession.mockResolvedValue({
      user: { id: seed.adminUserId },
      session: { activeOrganizationId: seed.churchAId },
    } as never);
    const role = await seedRole({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Greeter',
    });
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01Z'),
      endDate: new Date('2026-08-31Z'),
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday',
      start: new Date('2026-08-02T09:00:00Z'),
      end: new Date('2026-08-02T11:00:00Z'),
      status: 'scheduled',
    });
    const shift = await seedShift({
      label: 'Morning',
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-08-02T09:00:00Z'),
      endTime: new Date('2026-08-02T11:00:00Z'),
    });
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 2,
    });
    for (const name of ['Ana', 'Bruno']) {
      const person = await buildVolunteerWithMembership({
        db,
        churchId: seed.churchAId,
        ministryId: seed.ministryAId,
        name,
        email: `${randomUUID()}@test.com`,
        roleIds: [role.id],
        ministryAccessLevel: 'volunteer',
      });
      await buildAssignment({
        db,
        churchId: seed.churchAId,
        participationId: graph.participation.id,
        shiftId: shift.id,
        volunteerId: person.volunteer.id,
        roleId: role.id,
        shiftRequirementId: requirement.id,
        status: 'pending',
      });
    }
    const url = `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`;
    const before = (await app.inject({ method: 'GET', url })).json();
    const shiftOf = (board: typeof before) =>
      board.events[0].eventTimeBlocks[0].shifts[0];
    const assignmentsOf = (board: typeof before) => shiftOf(board).assignments;
    // Ana and Bruno tie on answer, last service and one place each, so the
    // name ranks Ana first. A place a deleted account holds is nobody's
    // workload: emptying the place of the one ranked first lowers their
    // workload below the other's and keeps the ranking (and the roster that
    // follows it); emptying the other's would rightly reorder both.
    const firstRanked = shiftOf(before).eligibleVolunteers[0].volunteerId;
    const gone = assignmentsOf(before).find(
      (placed: typeof before) => placed.volunteerId === firstRanked,
    ).id as string;

    await db
      .update(assignment)
      .set({ volunteerId: null })
      .where(eq(assignment.id, gone));
    const after = (await app.inject({ method: 'GET', url })).json();

    expect(assignmentsOf(before)).toHaveLength(2);
    // The same board, with that one place unnamed: every count and order kept.
    expect(after).toEqual({
      ...before,
      events: before.events.map((item: typeof before) => ({
        ...item,
        eventTimeBlocks: item.eventTimeBlocks.map((block: typeof before) => ({
          ...block,
          shifts: block.shifts.map((row: typeof before) => ({
            ...row,
            assignments: row.assignments.map((placedRow: typeof before) =>
              placedRow.id === gone
                ? { ...placedRow, volunteerId: null }
                : placedRow,
            ),
          })),
        })),
      })),
    });
    expect(
      assignmentsOf(after).find((placed: typeof before) => placed.id === gone),
    ).toMatchObject({ volunteerId: null });
  });

  it('gives each Volunteer on the board their photo, and nothing for a value that is not one', async () => {
    const seed = await seedSchedulingPhase3Base();
    getSession.mockResolvedValue({
      user: { id: seed.adminUserId },
      session: { activeOrganizationId: seed.churchAId },
    } as never);
    const role = await seedRole({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Greeter',
    });
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01Z'),
      endDate: new Date('2026-08-31Z'),
      state: 'open',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday',
      start: new Date('2026-08-02T09:00:00Z'),
      end: new Date('2026-08-02T11:00:00Z'),
      status: 'scheduled',
    });
    const shift = await seedShift({
      label: 'Morning',
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-08-02T09:00:00Z'),
      endTime: new Date('2026-08-02T11:00:00Z'),
    });
    await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const qualified = async (name: string) => {
      const { user } = await buildVolunteerWithMembership({
        db,
        churchId: seed.churchAId,
        ministryId: seed.ministryAId,
        name,
        email: `${randomUUID()}@test.com`,
        roleIds: [role.id],
        ministryAccessLevel: 'volunteer',
      });
      return user.id;
    };
    const ana = await qualified('Ana');
    await qualified('Bruno');
    const carla = await qualified('Carla');
    await setAccountImage({ userId: ana, image: photoKeyOf(ana) });
    await setAccountImage({ userId: carla, image: FOREIGN_IMAGE });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`,
    });

    const body: CycleBuilderResponse = response.json();
    const photos = Object.fromEntries(
      body.volunteers.map(({ volunteerName, photoUrl }) => [
        volunteerName,
        photoUrl,
      ]),
    );
    expect(photos).toEqual({
      Ana: photoUrlOf(ana),
      Bruno: null,
      Carla: null,
    });
    expect(response.body).not.toContain(FOREIGN_IMAGE);
  });

  it('preserves signed-out, non-manager and other-Ministry leader access decisions', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August',
      startDate: new Date('2026-08-01T00:00:00Z'),
      endDate: new Date('2026-08-31T00:00:00Z'),
      state: 'open',
    });
    const other = await buildMinistry({
      db,
      churchId: seed.churchAId,
      name: 'Other',
    });
    const volunteer = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Volunteer',
      email: `${randomUUID()}@test.com`,
      roleIds: [],
      ministryAccessLevel: 'volunteer',
    });
    const leader = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: other.id,
      name: 'Other leader',
      email: `${randomUUID()}@test.com`,
      roleIds: [],
      ministryAccessLevel: 'leader',
    });
    for (const userId of [volunteer.user.id, leader.user.id]) {
      await buildChurchMembership({
        db,
        churchId: seed.churchAId,
        userId,
        accessLevel: 'member',
      });
    }
    const url = `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`;
    const read = () => app.inject({ method: 'GET', url });
    getSession.mockResolvedValue(null as never);
    expect((await read()).statusCode).toBe(401);
    getSession.mockResolvedValue({
      user: { id: volunteer.user.id },
      session: { activeOrganizationId: seed.churchAId },
    } as never);
    expect((await read()).statusCode).toBe(403);
    const team = await buildTeam({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Team',
    });
    await buildTeamMembership({
      db,
      churchId: seed.churchAId,
      ministryMembershipId: volunteer.membership.id,
      teamId: team.id,
      accessLevel: 'leader',
    });
    expect((await read()).statusCode).toBe(403);

    getSession.mockResolvedValue({
      user: { id: leader.user.id },
      session: { activeOrganizationId: seed.churchAId },
    } as never);
    expect((await read()).statusCode).toBe(404);
  });
});

it('keeps builder and eligible read query counts bounded as assignment history grows across Events', async () => {
  const seed = await seedSchedulingPhase3Base();
  getSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: seed.churchAId },
  } as never);
  const role = await seedRole({
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    name: 'Greeter',
  });
  const holder = await buildVolunteerWithMembership({
    db,
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    name: 'Holder',
    email: `${randomUUID()}@test.com`,
    roleIds: [role.id],
    ministryAccessLevel: 'volunteer',
  });
  const cycle = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'August',
    startDate: new Date('2026-08-01Z'),
    endDate: new Date('2026-08-31Z'),
    state: 'open',
  });
  let targetShiftId = '';
  for (let index = 0; index < 3; index++) {
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: `Target ${index}`,
      start: new Date('2026-08-02T09:00:00Z'),
      end: new Date('2026-08-02T11:00:00Z'),
      status: 'scheduled',
    });
    const target = await seedShift({
      label: 'Target',
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-08-02T09:00:00Z'),
      endTime: new Date('2026-08-02T11:00:00Z'),
    });
    await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: target.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    targetShiftId = target.id;
  }
  const history = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'July',
    startDate: new Date('2026-07-01Z'),
    endDate: new Date('2026-07-31Z'),
    state: 'open',
  });
  const addHistory = async (index: number) => {
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: history.id,
      ministryId: seed.ministryAId,
      title: `Historical ${index}`,
      start: new Date('2026-07-02T09:00:00Z'),
      end: new Date('2026-07-02T11:00:00Z'),
      status: 'past',
    });
    const historicalShift = await seedShift({
      label: 'Historical',
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-07-02T09:00:00Z'),
      endTime: new Date('2026-07-02T11:00:00Z'),
    });
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: historicalShift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      db,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: historicalShift.id,
      volunteerId: holder.volunteer.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
  };
  await addHistory(0);
  const urls = [
    `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`,
    `/api/v1/assign/shifts/${targetShiftId}/eligible-volunteers`,
  ];
  for (const url of urls)
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(200);
  const { small, large } = await compareStatementCounts({
    app,
    requests: urls.map((url) => ({ method: 'GET', url })),
    grow: async () => {
      for (let index = 1; index < 9; index++) await addHistory(index);
    },
  });
  for (const { response } of [...small, ...large]) {
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Holder');
    expect(response.body).toContain('2026-07-02T09:00:00.000Z');
  }
  const smallHistory = small.map(({ statements }) => statements);
  expect(smallHistory.every((count) => count > 0)).toBe(true);
  const largeHistory = large.map(({ statements }) => statements);
  expect(largeHistory).toEqual(smallHistory);
});

it('keeps the builder read at a fixed statement count as the Cycle gains Events and Roles', async () => {
  const seed = await seedSchedulingPhase3Base();
  getSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: seed.churchAId },
  } as never);
  const cycle = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'August',
    startDate: new Date('2026-08-01Z'),
    endDate: new Date('2026-08-31Z'),
    state: 'open',
  });
  const addServedEvent = async (day: number) => {
    const start = new Date(`2026-08-${day}T09:00:00Z`);
    const end = new Date(`2026-08-${day}T11:00:00Z`);
    const role = await seedRole({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: `Role ${day}`,
    });
    await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: `Holder ${day}`,
      email: `${randomUUID()}@test.com`,
      roleIds: [role.id],
      ministryAccessLevel: 'volunteer',
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: `Service ${day}`,
      start,
      end,
      status: 'scheduled',
    });
    const served = await seedShift({
      label: `Service ${day}`,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: start,
      endTime: end,
    });
    await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: served.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
  };
  await addServedEvent(12);
  const url = `/api/v1/assign/cycles/${cycle.id}/builder?ministryId=${seed.ministryAId}`;
  expect((await app.inject({ method: 'GET', url })).statusCode).toBe(200);

  const { small, large } = await compareStatementCounts({
    app,
    requests: [{ method: 'GET', url }],
    grow: async () => {
      for (const day of [19, 26, 30]) await addServedEvent(day);
    },
  });

  expect(large[0]?.response.statusCode).toBe(200);
  expect(large[0]?.response.body).toContain('Holder 30');
  expect(large[0]?.statements).toBe(small[0]?.statements);
});
