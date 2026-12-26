import { assignment, ministryParticipation, swapRequest } from '@church/db';
import { resetClock, setTestClock } from '@lunalabs/time';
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
import { SwapRequestController } from '@/modules/scheduling/api/controllers/swap-request-controller';
import { SwapRequestListController } from '@/modules/scheduling/api/controllers/swap-request-list-controller';
import { DbSwapRequestListManager } from '@/modules/scheduling/application/db-swap-request-list-manager';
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
import { createRequestAuthorityGuard } from '@/tests/test-support/request-authority';
import {
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { buildDrizzleSwapRequestManager } from '@/tests/test-support/swap-request-manager';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);
let app: FastifyTypedInstance;

const HOUR = 3_600_000;
const REASON = 'Vou viajar com a família';

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const swapRequestManager = buildDrizzleSwapRequestManager({ db });
  const activeChurchResolver = new DbActiveChurchResolver({
    actorRepository,
    membershipRepository: new DrizzleChurchMembershipRepository({ db }),
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
  });
  const controllers = [
    new SwapRequestListController({
      sessionGateway: testSessionGateway(),
      swapRequestManager,
      swapRequestListManager: new DbSwapRequestListManager({
        swapRequestRepo: new DrizzleSwapRequestRepository({ db }),
      }),
      activeChurchResolver,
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
    }),
    new SwapRequestController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      swapRequestManager,
      activeChurchResolver,
    }),
  ];
  await app.register(
    async (instance) => {
      for (const controller of controllers)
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
  resetClock();
  await resetSchedulingPhase3Db();
});

/**
 * Maria serves as Teacher on a published Shift tomorrow and asks to swap it.
 * João holds the Role too; Ana leads the Ministry.
 */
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
    await seedRoleQualification({
      churchId,
      membershipId: seeded.membership.id,
      roleId: role.id,
    });
    return seeded;
  };
  const maria = await member('Maria Souza', 'maria@test.com', 'volunteer');
  const joao = await member('Joao Pereira', 'joao@test.com', 'volunteer');
  const ana = await member('Ana Leader', 'ana@test.com', 'leader');
  const startTime = new Date(Date.now() + 24 * HOUR);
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
  const mine = await buildAssignment({
    db,
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    volunteerId: maria.volunteer.id,
    roleId: role.id,
    shiftRequirementId: requirement.id,
    status: 'pending',
  });
  signInAs({ userId: maria.volunteer.userId, churchId });
  const raised = await app.inject({
    method: 'POST',
    url: `/api/v1/volunteer/assignments/${mine.id}/swap-requests`,
    payload: { note: REASON },
  });
  expect(raised.statusCode).toBe(201);
  const requestId = raised.json().id as string;
  return {
    base,
    churchId,
    ministryId,
    maria,
    joao,
    ana,
    role,
    shift,
    requirement,
    mine,
    requestId,
  };
}

type Graph = Awaited<ReturnType<typeof seedGraph>>;

function signInAs({
  userId,
  churchId,
}: {
  userId: string | null;
  churchId: string;
}) {
  getSession.mockResolvedValue(
    userId
      ? ({
          user: { id: userId },
          session: { activeOrganizationId: churchId },
        } as never)
      : null,
  );
}

const asAna = ({ ana, churchId }: Graph) =>
  signInAs({ userId: ana.volunteer.userId, churchId });

const act = async (
  { ministryId, requestId }: Graph,
  action: 'cover' | 'keep',
  body: object = {},
) => {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/swap-requests/${requestId}/${action}`,
    payload: body,
  });
  expect(response.statusCode).toBe(200);
};

const read = (ministryId: string, requestId: string) =>
  app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/swap-requests/${requestId}`,
  });

/** What every read of Maria's request names, whatever its outcome. */
const spotOf = ({ requestId, shift, role, requirement }: Graph) => ({
  id: requestId,
  volunteerName: 'Maria Souza',
  eventTitle: 'Sunday Service',
  roleName: 'Teacher',
  sectorName: 'Geral',
  shiftId: shift.id,
  roleId: role.id,
  sectorId: requirement.sectorId,
  startsAt: shift.startTime.toISOString(),
  endsAt: shift.endTime.toISOString(),
  note: REASON,
});

describe('Read one swap request', () => {
  it('covered with a replacement: names the spot after Maria’s Assignment is gone, who covered, who resolved it and both messages', async () => {
    const graph = await seedGraph();
    asAna(graph);
    await act(graph, 'cover', {
      replacementVolunteerId: graph.joao.volunteer.id,
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
    });
    expect(
      await db
        .select()
        .from(assignment)
        .where(eq(assignment.id, graph.mine.id)),
    ).toEqual([]);

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body).toEqual({
      ...spotOf(graph),
      status: 'covered',
      raisedAt: expect.any(String),
      coveredBy: 'Joao Pereira',
      resolvedBy: 'Ana Leader',
      resolvedAt: expect.any(String),
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
    });
  });

  it('covered by and resolved by People who deleted their accounts: both unnamed', async () => {
    const graph = await seedGraph();
    asAna(graph);
    await act(graph, 'cover', {
      replacementVolunteerId: graph.joao.volunteer.id,
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
    });
    const before = (await read(graph.ministryId, graph.requestId)).json();

    await db
      .update(swapRequest)
      .set({ closedBy: null, replacementVolunteerId: null })
      .where(eq(swapRequest.id, graph.requestId));
    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...before,
      coveredBy: null,
      resolvedBy: null,
    });
  });

  it('left open: covered with nobody in the spot and the message to Maria', async () => {
    const graph = await seedGraph();
    asAna(graph);
    await act(graph, 'cover', { reply: 'Boa viagem' });

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...spotOf(graph),
      status: 'covered',
      raisedAt: expect.any(String),
      resolvedBy: 'Ana Leader',
      resolvedAt: expect.any(String),
      reply: 'Boa viagem',
    });
  });

  it('kept: who kept Maria on and the answer', async () => {
    const graph = await seedGraph();
    asAna(graph);
    await act(graph, 'keep', { reply: 'Preciso de você' });

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...spotOf(graph),
      status: 'kept',
      raisedAt: expect.any(String),
      resolvedBy: 'Ana Leader',
      resolvedAt: expect.any(String),
      reply: 'Preciso de você',
    });
  });

  it('withdrawn: Maria took her request back', async () => {
    const graph = await seedGraph();
    const withdrawn = await app.inject({
      method: 'DELETE',
      url: `/api/v1/volunteer/assignments/${graph.mine.id}/swap-requests/current`,
    });
    expect(withdrawn.statusCode).toBe(204);
    asAna(graph);

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...spotOf(graph),
      status: 'withdrawn',
      raisedAt: expect.any(String),
      resolvedBy: 'Maria Souza',
      resolvedAt: expect.any(String),
    });
  });

  it('expired: still open when the Shift started, resolved by nobody', async () => {
    const graph = await seedGraph();
    asAna(graph);
    setTestClock({
      instant: new Date(
        graph.shift.startTime.getTime() + HOUR,
      ).toISOString() as never,
    });

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...spotOf(graph),
      status: 'expired',
      raisedAt: expect.any(String),
    });
  });

  it('a ChurchAdmin reads it too; the open request reads as open', async () => {
    const graph = await seedGraph();
    signInAs({ userId: graph.base.adminUserId, churchId: graph.churchId });

    const response = await read(graph.ministryId, graph.requestId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...spotOf(graph),
      status: 'open',
      raisedAt: expect.any(String),
    });
  });

  it('answers a concealed 404 to a non-leader, through another Ministry and for an unknown id', async () => {
    const graph = await seedGraph();
    asAna(graph);
    await act(graph, 'keep');

    signInAs({
      userId: graph.maria.volunteer.userId,
      churchId: graph.churchId,
    });
    const volunteer = await read(graph.ministryId, graph.requestId);
    signInAs({ userId: graph.base.adminUserId, churchId: graph.churchId });
    const otherMinistry = await read(graph.base.ministryBId, graph.requestId);
    const unknown = await read(graph.ministryId, crypto.randomUUID());

    expect(volunteer.statusCode).toBe(404);
    expect(otherMinistry.statusCode).toBe(404);
    expect(unknown.statusCode).toBe(404);
  });
});
