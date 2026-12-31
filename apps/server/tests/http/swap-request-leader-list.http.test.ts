import { assignment, ministryParticipation, swapRequest } from '@church/db';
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
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { SwapRequestListController } from '@/modules/scheduling/api/controllers/swap-request-list-controller';
import { DbSwapRequestListManager } from '@/modules/scheduling/application/db-swap-request-list-manager';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildAssignment } from '@/seeds/builders/scheduling';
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
import {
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
let app: FastifyTypedInstance;
const HOUR = 3_600_000;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const controller = new SwapRequestListController({
    sessionGateway: testSessionGateway(),
    swapRequestManager: {} as never,
    swapRequestListManager: new DbSwapRequestListManager({
      swapRequestRepo: new DrizzleSwapRequestRepository({ db }),
    }),
    activeChurchResolver: new DbActiveChurchResolver({
      actorRepository,
      membershipRepository: new DrizzleChurchMembershipRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    }),
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        permissionCatalog,
        actorRepository,
        scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [],
        }),
      }),
    }),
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

async function seedGraph() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Future',
    startDate: new Date('2030-10-01'),
    endDate: new Date('2030-10-31'),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId: cycle.id,
    title: 'Sunday Service',
    // Wide enough to hold Shifts before and after "now".
    start: new Date(Date.now() - 10 * 24 * HOUR),
    end: new Date(Date.now() + 10 * 24 * HOUR),
    status: 'scheduled',
  });
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(eq(ministryParticipation.id, graph.participation.id));
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const member = async (
    name: string,
    email: string,
    ministryAccessLevel: 'volunteer' | 'leader',
  ) => {
    const seeded = await seedVolunteerMembership({
      churchId,
      ministryId,
      name,
      email,
      ministryAccessLevel,
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: seeded.volunteer.userId,
      accessLevel: 'member',
    });
    return seeded;
  };
  const maria = await member('Maria Souza', 'maria@test.com', 'volunteer');
  const joao = await member('Joao Pereira', 'joao@test.com', 'volunteer');
  const ana = await member('Ana Leader', 'ana@test.com', 'leader');
  // A request on a Shift offset (hours) from now: [start, start + 2h].
  const requestOn = async ({
    volunteerId,
    startOffsetHours,
    status = 'open',
    note,
    raisedAt,
    startTime = new Date(Date.now() + startOffsetHours * HOUR),
  }: {
    volunteerId: string;
    startOffsetHours: number;
    status?: 'open' | 'expired';
    note?: string;
    raisedAt?: Date;
    startTime?: Date;
  }) => {
    const shift = await seedShift({
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime,
      endTime: new Date(startTime.getTime() + 2 * HOUR),
      label: 'Morning',
    });
    const requirement = await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const assigned = await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    const [row] = await db
      .insert(swapRequest)
      .values({
        churchId,
        assignmentId: assigned.id,
        status,
        note,
        raisedAt,
        raisedBy: (volunteerId === maria.volunteer.id ? maria : joao).volunteer
          .userId,
      })
      .returning();
    return row as NonNullable<typeof row>;
  };
  return { base, churchId, ministryId, cycle, maria, joao, ana, requestOn };
}

const signInAs = ({
  userId,
  churchId,
}: {
  userId: string | null;
  churchId: string;
}) =>
  getSession.mockResolvedValue(
    userId
      ? ({
          user: { id: userId },
          session: { activeOrganizationId: churchId },
        } as never)
      : null,
  );

const list = ({
  ministryId,
  query = '',
}: {
  ministryId: string;
  query?: string;
}) =>
  app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/swap-requests${query}`,
  });

describe('Leader swap request read', () => {
  it('lists open requests per Schedule with note, Shift line and open count; expired only until the Shift ends', async () => {
    const { base, churchId, ministryId, cycle, maria, joao, ana, requestOn } =
      await seedGraph();
    const upcoming = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
      note: 'Joao covers',
    });
    // Started 1h ago, ends in 1h: stored open, reported expired.
    await requestOn({ volunteerId: joao.volunteer.id, startOffsetHours: -1 });
    // Ended long ago: no longer listed.
    await requestOn({ volunteerId: joao.volunteer.id, startOffsetHours: -48 });
    // Closed requests are never listed.
    await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 48,
    }).then((row) =>
      db
        .update(swapRequest)
        .set({ status: 'withdrawn' })
        .where(eq(swapRequest.id, row.id)),
    );

    for (const userId of [ana.volunteer.userId, base.adminUserId]) {
      signInAs({ userId, churchId });
      const response = await list({ ministryId });
      expect(response.statusCode).toBe(200);
      const [schedule, ...rest] = response.json().schedules;
      expect(rest).toHaveLength(0);
      expect(schedule).toMatchObject({ cycleId: cycle.id, openCount: 1 });
      expect(
        schedule.requests.map((r: { status: string }) => r.status).sort(),
      ).toEqual(['expired', 'open']);
      const open = schedule.requests.find(
        (r: { status: string }) => r.status === 'open',
      );
      expect(open).toMatchObject({
        id: upcoming.id,
        assignmentId: upcoming.assignmentId,
        volunteerName: 'Maria Souza',
        eventTitle: 'Sunday Service',
        roleName: 'Teacher',
        note: 'Joao covers',
      });
      expect(open.raisedAt).toBeTruthy();
      expect(open.startsAt).toBeTruthy();
    }
  });

  it('filters by status: open leaves out started and stored-expired requests, expired keeps only those', async () => {
    const { churchId, ministryId, maria, joao, ana, requestOn } =
      await seedGraph();
    const upcoming = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const started = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: -1,
    });
    const stored = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: 30,
      status: 'expired',
    });
    signInAs({ userId: ana.volunteer.userId, churchId });

    const idsOf = async (query: string) => {
      const response = await list({ ministryId, query });
      expect(response.statusCode).toBe(200);
      return response
        .json()
        .schedules.flatMap((schedule: { requests: { id: string }[] }) =>
          schedule.requests.map(({ id }) => id),
        );
    };
    expect(await idsOf('?status=open')).toEqual([upcoming.id]);
    expect(await idsOf('?status=expired')).toEqual([started.id, stored.id]);
  });

  it('filters by Schedule (cycleId)', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    await requestOn({ volunteerId: maria.volunteer.id, startOffsetHours: 24 });
    signInAs({ userId: ana.volunteer.userId, churchId });
    const other = await list({
      ministryId,
      query: '?cycleId=99999999-9999-4999-8999-999999999999',
    });
    expect(other.json().schedules).toEqual([]);
  });

  it('is a concealed 404 for a Volunteer who does not lead the Ministry, 401 unsigned', async () => {
    const { churchId, ministryId, maria, requestOn } = await seedGraph();
    await requestOn({ volunteerId: maria.volunteer.id, startOffsetHours: 24 });
    signInAs({ userId: maria.volunteer.userId, churchId });
    const denied = await list({ ministryId });
    expect(denied.statusCode).toBe(404);
    expect(JSON.stringify(denied.json())).not.toContain('Joao');
    signInAs({ userId: null, churchId });
    expect((await list({ ministryId })).statusCode).toBe(401);
  });
});

describe('Leader swap request read: order, mark and earlier keep', () => {
  it('orders by Shift start, then raise time, then id', async () => {
    const { churchId, ministryId, maria, joao, ana, requestOn } =
      await seedGraph();
    const soon = new Date(Date.now() + 24 * HOUR);
    const later = new Date(Date.now() + 48 * HOUR);
    const raisedAt = new Date(Date.now() - HOUR);
    const latest = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 0,
      startTime: later,
    });
    const raisedLate = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: 0,
      startTime: soon,
      raisedAt: new Date(raisedAt.getTime() + 60_000),
    });
    const tieA = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 0,
      startTime: soon,
      raisedAt,
    });
    const tieB = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: 0,
      startTime: soon,
      raisedAt,
    });
    const ties = [tieA.id, tieB.id].sort();
    signInAs({ userId: ana.volunteer.userId, churchId });
    const [schedule] = (await list({ ministryId })).json().schedules;
    expect(schedule.requests.map((r: { id: string }) => r.id)).toEqual([
      ...ties,
      raisedLate.id,
      latest.id,
    ]);
  });

  it('carries who is looking (name, whether it is the caller, since when) and when an earlier request on the Assignment was kept', async () => {
    const { base, churchId, ministryId, maria, joao, ana, requestOn } =
      await seedGraph();
    const marked = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const since = new Date('2030-01-02T10:00:00.000Z');
    await db
      .update(swapRequest)
      .set({ lookingBy: ana.volunteer.userId, lookingSince: since })
      .where(eq(swapRequest.id, marked.id));
    const again = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: 30,
    });
    const keptAt = new Date('2026-01-01T09:00:00.000Z');
    // Two earlier requests on the same Assignment: the latest keep is reported.
    for (const [closedAt, status] of [
      [new Date('2025-12-01T09:00:00.000Z'), 'kept'],
      [keptAt, 'kept'],
      [new Date('2026-01-01T12:00:00.000Z'), 'withdrawn'],
    ] as const) {
      await db.insert(swapRequest).values({
        churchId,
        assignmentId: again.assignmentId,
        status,
        raisedBy: joao.volunteer.userId,
        raisedAt: new Date(closedAt.getTime() - HOUR),
        closedAt,
      });
    }

    signInAs({ userId: ana.volunteer.userId, churchId });
    const mine = (await list({ ministryId })).json().schedules[0].requests;
    expect(mine).toHaveLength(2);
    expect(mine[0]).toMatchObject({
      id: marked.id,
      looking: {
        name: 'Ana Leader',
        isMine: true,
        since: since.toISOString(),
        shared: false,
      },
    });
    expect(mine[0].earlierKeptAt).toBeUndefined();
    expect(mine[1].looking).toBeUndefined();
    expect(mine[1]).toMatchObject({
      id: again.id,
      earlierKeptAt: keptAt.toISOString(),
    });

    signInAs({ userId: base.adminUserId, churchId });
    const theirs = (await list({ ministryId })).json().schedules[0].requests;
    expect(theirs[0].looking).toEqual({
      name: 'Ana Leader',
      isMine: false,
      since: since.toISOString(),
      shared: false,
    });
  });
});

describe('Leader swap request read: a Person who deleted their account', () => {
  it('keeps the request of a Volunteer who deleted their account, unnamed, in the same order and count', async () => {
    const { churchId, ministryId, maria, joao, ana, requestOn } =
      await seedGraph();
    const first = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    await requestOn({ volunteerId: joao.volunteer.id, startOffsetHours: 30 });
    signInAs({ userId: ana.volunteer.userId, churchId });
    const [before] = (await list({ ministryId })).json().schedules;

    await db
      .update(assignment)
      .set({ volunteerId: null })
      .where(eq(assignment.id, first.assignmentId));
    const after = (await list({ ministryId })).json().schedules;

    expect(before.requests).toHaveLength(2);
    expect(after).toEqual([
      {
        ...before,
        requests: [
          { ...before.requests[0], volunteerName: null },
          before.requests[1],
        ],
      },
    ]);
  });

  it('keeps the mark of a leader who deleted their account, unnamed', async () => {
    const { churchId, ministryId, maria, ana, base, requestOn } =
      await seedGraph();
    const marked = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const since = new Date('2030-01-02T10:00:00.000Z');
    await db
      .update(swapRequest)
      .set({ lookingBy: ana.volunteer.userId, lookingSince: since })
      .where(eq(swapRequest.id, marked.id));
    signInAs({ userId: base.adminUserId, churchId });
    const [before] = (await list({ ministryId })).json().schedules;

    await db
      .update(swapRequest)
      .set({ lookingBy: null })
      .where(eq(swapRequest.id, marked.id));
    const [after] = (await list({ ministryId })).json().schedules;

    expect(after).toEqual({
      ...before,
      requests: [
        {
          ...before.requests[0],
          looking: {
            name: null,
            isMine: false,
            since: since.toISOString(),
            shared: false,
          },
        },
      ],
    });
  });
});

describe('Schedule open swap request count', () => {
  it('counts only persisted-open, not-started requests and agrees with the leader list', async () => {
    const { churchId, ministryId, cycle, maria, joao, ana, requestOn } =
      await seedGraph();
    const count = async () => {
      const rows = await new DrizzleMinistryParticipationRepository({
        db,
      }).countScheduleOpenSwapRequests({
        churchId: churchId as ChurchId,
        ministryIds: [ministryId as MinistryId],
        cycleIds: [cycle.id as CycleId],
      });
      return rows[0]?.count ?? 0;
    };
    expect(await count()).toBe(0);

    await requestOn({ volunteerId: maria.volunteer.id, startOffsetHours: 24 });
    expect(await count()).toBe(1);

    await requestOn({ volunteerId: joao.volunteer.id, startOffsetHours: 30 });
    // Derived-expired (Shift started) and closed requests never contribute.
    await requestOn({ volunteerId: joao.volunteer.id, startOffsetHours: -1 });
    await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 48,
    }).then((row) =>
      db
        .update(swapRequest)
        .set({ status: 'kept' })
        .where(eq(swapRequest.id, row.id)),
    );

    signInAs({ userId: ana.volunteer.userId, churchId });
    const [schedule] = (await list({ ministryId })).json().schedules;
    expect(await count()).toBe(2);
    expect(schedule.openCount).toBe(2);
  });
});
