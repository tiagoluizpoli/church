import { appConfig } from '@church/app-config';
import { ministryParticipation, outboxMessage, swapRequest } from '@church/db';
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
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { SwapRequestListController } from '@/modules/scheduling/api/controllers/swap-request-list-controller';
import { DbSwapRequestListManager } from '@/modules/scheduling/application/db-swap-request-list-manager';
import { DbSwapRequestManager } from '@/modules/scheduling/application/db-swap-request-manager';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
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
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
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
import { buildDrizzleSwapRequestCoverDependencies } from '@/tests/test-support/swap-request-cover-notices';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);
let app: FastifyTypedInstance;

function makeManager(database: typeof db = db) {
  const eventRepo = new DrizzleEventRepository({ db: database });
  const ministryRepo = new DrizzleMinistryRepository({
    db: database,
    reviewAnswers: [],
  });
  return new DbSwapRequestManager({
    swapRequestRepo: new DrizzleSwapRequestRepository({ db: database }),
    assignmentRepo: new DrizzleAssignmentRepository({ db: database }),
    participationRepo: new DrizzleMinistryParticipationRepository({
      db: database,
    }),
    shiftRepo: new DrizzleShiftRepository({ db: database }),
    eventRepo,
    ministryRepo,
    roleRepo: new DrizzleRoleRepository({ db: database }),
    churchRepo: new DrizzleChurchRepository({ db: database }),
    volunteerRepo: new DrizzleVolunteerRepository({ db: database }),
    recipients: new ChurchRecipients({
      churchRepository: new DrizzleChurchRepository({ db: database }),
      volunteerRepository: new DrizzleVolunteerRepository({ db: database }),
    }),
    notifications: new ChurchNotifications({
      schemas: schedulingNotificationRequestDataSchemas,
      churchIdentity: nullChurchIdentity,
      outboxRepository: new DrizzleOutboxRepository({ db: database }),
      namedFields: notificationNamedFields,
    }),
    undoWindows: new UndoWindows({
      outboxRepository: new DrizzleOutboxRepository({ db: database }),
      config: appConfig,
    }),
    auditRepo: new DrizzleAssignmentAuditRepository({ db: database }),
    ...buildDrizzleSwapRequestCoverDependencies({
      db: database,
      notifications: new ChurchNotifications({
        schemas: schedulingNotificationRequestDataSchemas,
        churchIdentity: nullChurchIdentity,
        outboxRepository: new DrizzleOutboxRepository({ db: database }),
        namedFields: notificationNamedFields,
      }),
    }),
    authorityManager: new DbAuthorityManager({
      permissionCatalog,
      actorRepository: new DrizzleAuthorityActorResolver({ db: database }),
      scopeRepository: new DrizzleSchedulingScopeResolver({ db: database }),
      ministryRepository: ministryRepo,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db: database }),
    config: appConfig,
  });
}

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
  }: {
    volunteerId: string;
    startOffsetHours: number;
    status?: 'open' | 'expired';
    note?: string;
  }) => {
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
        raisedBy: (volunteerId === maria.volunteer.id ? maria : joao).volunteer
          .userId,
      })
      .returning();
    return row as NonNullable<typeof row>;
  };
  return {
    base,
    churchId,
    ministryId,
    cycle,
    role,
    maria,
    joao,
    ana,
    requestOn,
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

const mark = ({
  method,
  ministryId,
  swapRequestId,
  shared,
}: {
  method: 'PUT' | 'DELETE';
  ministryId: string;
  swapRequestId: string;
  shared?: boolean;
}) =>
  app.inject({
    method,
    url: `/api/v1/ministries/${ministryId}/swap-requests/${swapRequestId}/mark`,
    ...(shared === undefined ? {} : { payload: { shared } }),
  });

const statusOf = async (id: string) =>
  (await db.select().from(swapRequest).where(eq(swapRequest.id, id)))[0];

// Only for what no read shows: a closed request's mark and the shared flag a clear resets.
const markOf = async (id: string) => {
  const [row] = await db
    .select()
    .from(swapRequest)
    .where(eq(swapRequest.id, id));
  return {
    by: row?.lookingBy ?? null,
    since: row?.lookingSince ?? null,
    shared: row?.lookingShared ?? null,
  };
};

// The mark as the signed-in leader reads it on the swap request list.
const lookingOn = async ({
  ministryId,
  swapRequestId,
}: {
  ministryId: string;
  swapRequestId: string;
}) => {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/swap-requests`,
  });
  expect(response.statusCode).toBe(200);
  const request = response
    .json()
    .schedules.flatMap((s: { requests: object[] }) => s.requests)
    .find((r: { id: string }) => r.id === swapRequestId);
  expect(request).toBeDefined();
  return request.looking;
};

describe('Mark a swap request as being looked into', () => {
  it('sets the mark to the caller, lets another leader take it over and its holder clear it, sending nothing', async () => {
    const { base, churchId, ministryId, maria, ana, requestOn } =
      await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });

    const looking = () => lookingOn({ ministryId, swapRequestId: row.id });

    signInAs({ userId: ana.volunteer.userId, churchId });
    const before = Date.now();
    expect(
      (await mark({ method: 'PUT', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(204);
    const set = await looking();
    expect(set).toEqual({
      name: 'Ana Leader',
      isMine: true,
      since: expect.any(String),
      shared: false,
    });
    expect(new Date(set.since).getTime()).toBeGreaterThanOrEqual(before - 1000);

    // A ChurchAdmin takes it over: the mark moves to them.
    signInAs({ userId: base.adminUserId, churchId });
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: false,
    });
    expect(
      (await mark({ method: 'PUT', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Scheduling Admin',
      isMine: true,
    });

    // Clearing someone else's mark changes nothing.
    signInAs({ userId: ana.volunteer.userId, churchId });
    expect(
      (await mark({ method: 'DELETE', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Scheduling Admin',
      isMine: false,
    });

    signInAs({ userId: base.adminUserId, churchId });
    expect(
      (await mark({ method: 'DELETE', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(204);
    expect(await looking()).toBeUndefined();
    expect(await db.select().from(outboxMessage)).toHaveLength(0);
    expect((await statusOf(row.id))?.status).toBe('open');
  });

  it('starts unshared, lets the holder share and unshare it, carries sharing over a takeover and resets it on clear, sending nothing', async () => {
    const { base, churchId, ministryId, maria, ana, requestOn } =
      await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const put = (shared?: boolean) =>
      mark({ method: 'PUT', ministryId, swapRequestId: row.id, shared });
    const looking = () => lookingOn({ ministryId, swapRequestId: row.id });

    signInAs({ userId: ana.volunteer.userId, churchId });
    expect((await put()).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: true,
      shared: false,
    });
    expect((await put(true)).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: true,
      shared: true,
    });
    // Holding it, a PUT without `shared` keeps the choice.
    expect((await put()).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: true,
      shared: true,
    });

    // A takeover keeps sharing, under the new holder, who can unshare it.
    signInAs({ userId: base.adminUserId, churchId });
    expect((await put()).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Scheduling Admin',
      isMine: true,
      shared: true,
    });
    expect((await put(false)).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Scheduling Admin',
      isMine: true,
      shared: false,
    });

    // A takeover may share at once; clearing resets it.
    signInAs({ userId: ana.volunteer.userId, churchId });
    expect((await put(true)).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: true,
      shared: true,
    });
    expect(
      (await mark({ method: 'DELETE', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(204);
    expect(await looking()).toBeUndefined();
    // No read shows a cleared mark's flag: the row says the clear reset it.
    expect(await markOf(row.id)).toEqual({
      by: null,
      since: null,
      shared: false,
    });
    // A fresh mark after a clear starts unshared again.
    expect((await put()).statusCode).toBe(204);
    expect(await looking()).toMatchObject({
      name: 'Ana Leader',
      isMine: true,
      shared: false,
    });
    expect(await db.select().from(outboxMessage)).toHaveLength(0);
  });

  it('“Assumir” keeps the mark shared or unshared as it was, as both leaders read it, sending nothing', async () => {
    const { base, churchId, ministryId, maria, joao, ana, requestOn } =
      await seedGraph();
    const shared = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const quiet = await requestOn({
      volunteerId: joao.volunteer.id,
      startOffsetHours: 48,
    });
    const looking = (id: string) =>
      lookingOn({ ministryId, swapRequestId: id });

    signInAs({ userId: ana.volunteer.userId, churchId });
    await mark({
      method: 'PUT',
      ministryId,
      swapRequestId: shared.id,
      shared: true,
    });
    await mark({ method: 'PUT', ministryId, swapRequestId: quiet.id });

    signInAs({ userId: base.adminUserId, churchId });
    expect(await looking(shared.id)).toMatchObject({
      name: 'Ana Leader',
      isMine: false,
      shared: true,
    });
    for (const id of [shared.id, quiet.id]) {
      expect(
        (await mark({ method: 'PUT', ministryId, swapRequestId: id }))
          .statusCode,
      ).toBe(204);
    }
    expect(await looking(shared.id)).toMatchObject({
      name: 'Scheduling Admin',
      isMine: true,
      shared: true,
    });
    expect(await looking(quiet.id)).toMatchObject({
      name: 'Scheduling Admin',
      isMine: true,
      shared: false,
    });

    // The new holder can untick it; the former one reads that.
    await mark({
      method: 'PUT',
      ministryId,
      swapRequestId: shared.id,
      shared: false,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    expect(await looking(shared.id)).toMatchObject({
      name: 'Scheduling Admin',
      isMine: false,
      shared: false,
    });
    expect(await db.select().from(outboxMessage)).toHaveLength(0);
  });

  it('undoing a keep or a cover inside the Undo window reopens the request with its shared mark', async () => {
    const { churchId, ministryId, role, maria, ana, requestOn } =
      await seedGraph();
    // Undoing a cover checks the board's rules again: Maria must hold the Role.
    await seedRoleQualification({
      churchId,
      membershipId: maria.membership.id,
      roleId: role.id,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    // Shifts apart, so Maria's kept one does not clash with the covered one's undo.
    for (const [action, startOffsetHours, closedAs] of [
      ['keep', 24, 'kept'],
      ['cover', 72, 'covered'],
    ] as const) {
      const row = await requestOn({
        volunteerId: maria.volunteer.id,
        startOffsetHours,
      });
      await mark({
        method: 'PUT',
        ministryId,
        swapRequestId: row.id,
        shared: true,
      });
      const resolved = await app.inject({
        method: 'POST',
        url: `/api/v1/ministries/${ministryId}/swap-requests/${row.id}/${action}`,
        // A cover without a Replacement ("Só tirar").
        payload: {},
      });
      expect(resolved.statusCode).toBe(200);
      expect((await statusOf(row.id))?.status).toBe(closedAs);

      const undone = await app.inject({
        method: 'POST',
        url: `/api/v1/ministries/${ministryId}/swap-requests/${row.id}/undo`,
        payload: { undoKey: resolved.json().undoKey },
      });
      expect(undone.statusCode).toBe(204);
      expect((await statusOf(row.id))?.status).toBe('open');
      expect(
        await lookingOn({ ministryId, swapRequestId: row.id }),
      ).toMatchObject({ name: 'Ana Leader', isMine: true, shared: true });
    }
  });

  it('refuses a non-boolean `shared` with 422', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    const response = await app.inject({
      method: 'PUT',
      url: `/api/v1/ministries/${ministryId}/swap-requests/${row.id}/mark`,
      payload: { shared: 'yes' },
    });
    expect(response.statusCode).toBe(422);
    expect(
      await lookingOn({ ministryId, swapRequestId: row.id }),
    ).toBeUndefined();
  });

  it('refuses a closed or Shift-expired request with 409 and keeps a closed request’s mark', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const closed = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    await mark({ method: 'PUT', ministryId, swapRequestId: closed.id });
    await db
      .update(swapRequest)
      .set({ status: 'kept' })
      .where(eq(swapRequest.id, closed.id));
    const started = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: -1,
    });

    for (const id of [closed.id, started.id]) {
      for (const method of ['PUT', 'DELETE'] as const) {
        const response = await mark({
          method,
          ministryId,
          swapRequestId: id,
          ...(method === 'PUT' ? { shared: true } : {}),
        });
        expect(response.statusCode).toBe(409);
        expect(response.json().error).toBe('SWAP_REQUEST_NOT_OPEN');
      }
    }
    // A closed request leaves every read, so only its row shows the mark kept.
    expect((await markOf(closed.id)).by).toBe(ana.volunteer.userId);
    expect(
      await lookingOn({ ministryId, swapRequestId: started.id }),
    ).toBeUndefined();
  });

  it('answers 401 unsigned and a concealed 404 for non-leaders, other Ministries and unknown requests', async () => {
    const { base, churchId, ministryId, maria, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const otherLeader = await seedVolunteerMembership({
      churchId,
      ministryId: base.ministryBId,
      name: 'Bia Other',
      email: 'bia@test.com',
      ministryAccessLevel: 'leader',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: otherLeader.volunteer.userId,
      accessLevel: 'member',
    });
    const attempts = [
      { userId: maria.volunteer.userId, ministryId, swapRequestId: row.id },
      {
        userId: otherLeader.volunteer.userId,
        ministryId,
        swapRequestId: row.id,
      },
      {
        userId: otherLeader.volunteer.userId,
        ministryId: base.ministryBId,
        swapRequestId: row.id,
      },
      {
        userId: base.adminUserId,
        ministryId,
        swapRequestId: '99999999-9999-4999-8999-999999999999',
      },
    ];
    for (const { userId, ...target } of attempts) {
      signInAs({ userId, churchId });
      for (const method of ['PUT', 'DELETE'] as const) {
        expect((await mark({ method, ...target })).statusCode).toBe(404);
      }
    }
    signInAs({ userId: null, churchId });
    expect(
      (await mark({ method: 'PUT', ministryId, swapRequestId: row.id }))
        .statusCode,
    ).toBe(401);
    signInAs({ userId: base.adminUserId, churchId });
    expect(
      await lookingOn({ ministryId, swapRequestId: row.id }),
    ).toBeUndefined();
  });
});
