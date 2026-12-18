import {
  assignment,
  assignmentAudit,
  ministryParticipation,
  outboxMessage,
  shift,
  swapRequest,
} from '@church/db';
import { resetClock, setTestClock } from '@lunalabs/time';
import { and, eq, inArray } from 'drizzle-orm';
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

const makeManager = () => buildDrizzleSwapRequestManager({ db });

const HOUR = 3_600_000;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const controller = new SwapRequestListController({
    sessionGateway: testSessionGateway(),
    swapRequestManager: makeManager(),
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
  resetClock();
  await resetSchedulingPhase3Db();
});

/**
 * Maria serves as Teacher on a published Shift tomorrow and asks to swap it.
 * João and Rita hold the Role; Pedro is in the Ministry without it; Ana leads.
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
    qualified: boolean,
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
    if (qualified)
      await seedRoleQualification({
        churchId,
        membershipId: seeded.membership.id,
        roleId: role.id,
      });
    return seeded;
  };
  const maria = await member(
    'Maria Souza',
    'maria@test.com',
    'volunteer',
    true,
  );
  const joao = await member('Joao Pereira', 'joao@test.com', 'volunteer', true);
  const rita = await member('Rita Lima', 'rita@test.com', 'volunteer', true);
  const pedro = await member(
    'Pedro Alves',
    'pedro@test.com',
    'volunteer',
    false,
  );
  const ana = await member('Ana Leader', 'ana@test.com', 'leader', false);
  /** A Teacher spot on a Shift `startOffsetHours` from now, two hours long. */
  const spotAt = async (startOffsetHours: number) => {
    const startTime = new Date(Date.now() + startOffsetHours * HOUR);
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
    return { shift, requirement };
  };
  const assign = async (
    spot: Awaited<ReturnType<typeof spotAt>>,
    volunteerId: string,
  ) =>
    buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: spot.shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: spot.requirement.id,
      status: 'pending',
    });
  const spot = await spotAt(24);
  const mine = await assign(spot, maria.volunteer.id);
  const [row] = await db
    .insert(swapRequest)
    .values({
      churchId,
      assignmentId: mine.id,
      status: 'open',
      note: 'Vou viajar com a família',
      raisedBy: maria.volunteer.userId,
      lookingBy: ana.volunteer.userId,
      lookingSince: new Date('2030-01-01T10:00:00.000Z'),
    })
    .returning();
  const request = row as NonNullable<typeof row>;
  return {
    base,
    churchId,
    ministryId,
    maria,
    joao,
    rita,
    pedro,
    ana,
    spot,
    spotAt,
    assign,
    mine,
    request,
  };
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

const post = (
  ministryId: string,
  swapRequestId: string,
  action: 'cover' | 'undo',
  body: object = {},
) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/swap-requests/${swapRequestId}/${action}`,
    payload: body,
  });

const requestRow = async (id: string) =>
  (await db.select().from(swapRequest).where(eq(swapRequest.id, id)))[0];
const assignmentsOn = (requirementId: string) =>
  db
    .select()
    .from(assignment)
    .where(eq(assignment.shiftRequirementId, requirementId));
const coverRows = () =>
  db
    .select()
    .from(outboxMessage)
    .then((rows) =>
      rows.filter((row) =>
        ['swap_request_covered', 'swap_request_placed'].includes(
          (row.payload as { kind: string }).kind,
        ),
      ),
    );

describe('Cover a swap request', () => {
  it('puts João in Maria’s spot, closes the request as covered with both messages and who took it, and holds both notices for the window', async () => {
    const { churchId, ministryId, maria, joao, ana, spot, mine, request } =
      await seedGraph();
    signInAs({ userId: ana.volunteer.userId, churchId });

    const response = await post(ministryId, request.id, 'cover', {
      replacementVolunteerId: joao.volunteer.id,
      reply: '  Boa viagem  ',
      placedMessage: ' Obrigada por cobrir ',
    });

    expect(response.statusCode).toBe(200);
    const window = response.json();
    expect(Object.keys(window).sort()).toEqual(['endsAt', 'undoKey']);
    const onSpot = await assignmentsOn(spot.requirement.id);
    expect(onSpot).toHaveLength(1);
    expect(onSpot[0]).toMatchObject({
      volunteerId: joao.volunteer.id,
      status: 'pending',
    });
    expect(onSpot[0]?.id).not.toBe(mine.id);
    expect(await requestRow(request.id)).toMatchObject({
      status: 'covered',
      closedBy: ana.volunteer.userId,
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
      replacementVolunteerId: joao.volunteer.id,
      undoKey: window.undoKey,
    });
    const rows = await coverRows();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.undoKey).toBe(window.undoKey);
      expect(row.scheduledFor.toISOString()).toBe(window.endsAt);
    }
    expect(rows.map(({ payload }) => payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'swap_request_covered',
          to: { userId: maria.volunteer.userId, churchId },
          data: expect.objectContaining({
            leaderName: 'Ana Leader',
            message: 'Boa viagem',
          }),
        }),
        expect.objectContaining({
          kind: 'swap_request_placed',
          to: { userId: joao.volunteer.userId, churchId },
          data: expect.objectContaining({
            assignmentId: onSpot[0]?.id,
            message: 'Obrigada por cobrir',
          }),
        }),
      ]),
    );
  });

  it('Só tirar: takes Maria off, leaves the spot open and holds only her notice', async () => {
    const { churchId, ministryId, maria, ana, spot, request } =
      await seedGraph();
    signInAs({ userId: ana.volunteer.userId, churchId });

    const response = await post(ministryId, request.id, 'cover', {
      placedMessage: 'nobody reads this',
    });

    expect(response.statusCode).toBe(200);
    expect(await assignmentsOn(spot.requirement.id)).toEqual([]);
    expect(await requestRow(request.id)).toMatchObject({
      status: 'covered',
      reply: null,
      placedMessage: null,
      replacementVolunteerId: null,
    });
    const rows = await coverRows();
    expect(rows.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({
        kind: 'swap_request_covered',
        to: { userId: maria.volunteer.userId, churchId },
      }),
    ]);
    expect(rows[0]?.undoKey).toBe(response.json().undoKey);
  });

  it.each([
    ['without the Role', 'pedro', 'NOT_QUALIFIED'],
    ['already serving at the same time', 'rita', 'DUPLICATE_ASSIGNMENT'],
  ] as const)('refuses a replacement %s under the board’s rules, changing nothing', async (_case, who, reason) => {
    const graph = await seedGraph();
    const { churchId, ministryId, ana, spot, mine, request, spotAt, assign } =
      graph;
    // Rita already serves on an overlapping Shift.
    await assign(await spotAt(25), graph.rita.volunteer.id);
    signInAs({ userId: ana.volunteer.userId, churchId });

    const response = await post(ministryId, request.id, 'cover', {
      replacementVolunteerId: graph[who].volunteer.id,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'HARD_CONSTRAINT_VIOLATION',
      reason,
    });
    expect(
      (await assignmentsOn(spot.requirement.id)).map(({ id }) => id),
    ).toEqual([mine.id]);
    expect((await requestRow(request.id))?.status).toBe('open');
    expect(await coverRows()).toEqual([]);
  });

  it('refuses a closed request or one whose Shift has started with 409 SWAP_REQUEST_NOT_OPEN', async () => {
    const graph = await seedGraph();
    const { churchId, ministryId, ana, maria, request, spotAt, assign } = graph;
    await db
      .update(swapRequest)
      .set({ status: 'kept', closedAt: new Date() })
      .where(eq(swapRequest.id, request.id));
    const started = await assign(await spotAt(-1), maria.volunteer.id);
    const [startedRequest] = await db
      .insert(swapRequest)
      .values({
        churchId,
        assignmentId: started.id,
        status: 'open',
        note: 'Fiquei doente hoje cedo',
        raisedBy: maria.volunteer.userId,
      })
      .returning();
    signInAs({ userId: ana.volunteer.userId, churchId });

    for (const id of [request.id, startedRequest?.id as string]) {
      const response = await post(ministryId, id, 'cover');
      expect(response.statusCode).toBe(409);
      expect(response.json().error).toBe('SWAP_REQUEST_NOT_OPEN');
    }
    expect(
      await db.select().from(assignment).where(eq(assignment.id, started.id)),
    ).toHaveLength(1);
    expect(await coverRows()).toEqual([]);
  });

  it('lets one of two concurrent resolvers win; the other is refused with 409', async () => {
    const { churchId, ministryId, joao, rita, ana, spot, request } =
      await seedGraph();
    signInAs({ userId: ana.volunteer.userId, churchId });

    const responses = await Promise.all([
      post(ministryId, request.id, 'cover', {
        replacementVolunteerId: joao.volunteer.id,
      }),
      post(ministryId, request.id, 'cover', {
        replacementVolunteerId: rita.volunteer.id,
      }),
    ]);

    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await assignmentsOn(spot.requirement.id)).toHaveLength(1);
    expect(await coverRows()).toHaveLength(2);
  });

  it('answers a concealed 404 to a non-leader, changing nothing', async () => {
    const { churchId, ministryId, maria, mine, request } = await seedGraph();
    signInAs({ userId: maria.volunteer.userId, churchId });

    const response = await post(ministryId, request.id, 'cover');

    expect(response.statusCode).toBe(404);
    expect(
      await db.select().from(assignment).where(eq(assignment.id, mine.id)),
    ).toHaveLength(1);
  });
});

describe('Undo a cover', () => {
  async function coveredByAna(replacement: 'joao' | 'none' = 'joao') {
    const graph = await seedGraph();
    const { churchId, ministryId, ana, mine, request } = graph;
    const [assignedBefore] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, mine.id));
    const requestBefore = await requestRow(request.id);
    signInAs({ userId: ana.volunteer.userId, churchId });
    const covered = await post(ministryId, request.id, 'cover', {
      ...(replacement === 'joao'
        ? { replacementVolunteerId: graph.joao.volunteer.id }
        : {}),
      reply: 'Boa viagem',
      placedMessage: 'Obrigada',
    });
    expect(covered.statusCode).toBe(200);
    const window = covered.json() as { undoKey: string; endsAt: string };
    return { ...graph, assignedBefore, requestBefore, window };
  }

  const undo = (ministryId: string, id: string, undoKey: string) =>
    post(ministryId, id, 'undo', { undoKey });

  const expectStillCovered = async (id: string) => {
    expect((await requestRow(id))?.status).toBe('covered');
    expect((await coverRows()).length).toBeGreaterThan(0);
  };

  it.each([
    'joao',
    'none',
  ] as const)('puts Maria back under her original Assignment id, takes the replacement off, reopens the request as it was and tells nobody (replacement: %s)', async (replacement) => {
    const {
      ministryId,
      spot,
      mine,
      request,
      assignedBefore,
      requestBefore,
      window,
    } = await coveredByAna(replacement);

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(204);
    expect(await assignmentsOn(spot.requirement.id)).toEqual([assignedBefore]);
    expect(await requestRow(request.id)).toEqual(requestBefore);
    expect(await coverRows()).toEqual([]);
    const audits = await db
      .select()
      .from(assignmentAudit)
      .where(
        and(
          eq(assignmentAudit.assignmentId, mine.id),
          eq(assignmentAudit.correlationId, window.undoKey),
        ),
      );
    expect(audits.map(({ action }) => action)).toEqual(['created']);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED once the window has ended, changing nothing', async () => {
    const { ministryId, request, window } = await coveredByAna();
    setTestClock({ instant: window.endsAt as never });

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('UNDO_WINDOW_CLOSED');
    await expectStillCovered(request.id);
  });

  it('is refused with 409 SWAP_REQUEST_CHANGED once the Shift has started inside the window, changing nothing', async () => {
    const { ministryId, spot, request, window } = await coveredByAna();
    await db
      .update(shift)
      .set({ startTime: new Date(Date.now() - 60_000) })
      .where(eq(shift.id, spot.shift.id));

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillCovered(request.id);
  });

  it('is refused with 409 SWAP_REQUEST_CHANGED once the replacement left the spot', async () => {
    const { ministryId, spot, request, window } = await coveredByAna();
    await db
      .delete(assignment)
      .where(eq(assignment.shiftRequirementId, spot.requirement.id));

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillCovered(request.id);
  });

  it('is refused with 409 SWAP_REQUEST_CHANGED once someone else took the spot left open', async () => {
    const { ministryId, spot, rita, request, window, assign } =
      await coveredByAna('none');
    await assign(spot, rita.volunteer.id);

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillCovered(request.id);
  });

  it('is refused with 409 SWAP_REQUEST_CHANGED once Maria serves at the same time elsewhere', async () => {
    const { ministryId, maria, request, window, spotAt, assign } =
      await coveredByAna();
    await assign(await spotAt(25), maria.volunteer.id);

    const response = await undo(ministryId, request.id, window.undoKey);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillCovered(request.id);
    expect(
      await db
        .select()
        .from(assignment)
        .where(inArray(assignment.volunteerId, [maria.volunteer.id])),
    ).toHaveLength(1);
  });

  it('is refused for anyone but the resolver: 403 for another leader, 404 for a non-leader', async () => {
    const { churchId, ministryId, base, maria, request, window } =
      await coveredByAna();

    signInAs({ userId: base.adminUserId, churchId });
    const admin = await undo(ministryId, request.id, window.undoKey);
    signInAs({ userId: maria.volunteer.userId, churchId });
    const volunteer = await undo(ministryId, request.id, window.undoKey);

    expect(admin.statusCode).toBe(403);
    expect(admin.json().error).toBe('FORBIDDEN');
    expect(volunteer.statusCode).toBe(404);
    await expectStillCovered(request.id);
  });
});
