import { appConfig } from '@church/app-config';
import * as schema from '@church/db';
import {
  assignment,
  assignmentAudit,
  ministryParticipation,
  outboxMessage,
  swapRequest,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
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
import { buildSector } from '@/seeds/builders/ministry';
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
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import {
  seedRequirement,
  seedRole,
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
  const outboxRepository = new DrizzleOutboxRepository({ db: database });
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
      outboxRepository,
      namedFields: notificationNamedFields,
    }),
    undoWindows: new UndoWindows({ outboxRepository, config: appConfig }),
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
  resetClock();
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

const keep = ({
  ministryId,
  swapRequestId,
  body = {},
}: {
  ministryId: string;
  swapRequestId: string;
  body?: object;
}) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/swap-requests/${swapRequestId}/keep`,
    payload: body,
  });

const statusOf = async (id: string) =>
  (await db.select().from(swapRequest).where(eq(swapRequest.id, id)))[0];
const outbox = () =>
  db
    .select()
    .from(outboxMessage)
    .then((rows) =>
      rows.filter(
        (row) =>
          (row.payload as { kind?: string }).kind === 'swap_request_answered',
      ),
    );

describe('Keep a swap request', () => {
  it('closes as kept with the trimmed reply, leaves the Assignment, and holds one N8 to the Volunteer for the undo window', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const [before] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, row.assignmentId));
    signInAs({ userId: ana.volunteer.userId, churchId });

    const response = await keep({
      ministryId,
      swapRequestId: row.id,
      body: { reply: '  Stay with us  ' },
    });

    expect(response.statusCode).toBe(200);
    const window = response.json();
    expect(Object.keys(window).sort()).toEqual(['endsAt', 'undoKey']);
    expect(await statusOf(row.id)).toMatchObject({
      status: 'kept',
      reply: 'Stay with us',
      closedBy: ana.volunteer.userId,
    });
    expect((await statusOf(row.id))?.closedAt).toBeTruthy();
    const [after] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, row.assignmentId));
    expect(after).toEqual(before);
    const sent = await outbox();
    expect(sent).toHaveLength(1);
    // Held: the drainer claims it only once the window ends.
    expect(sent[0]?.undoKey).toBe(window.undoKey);
    expect(sent[0]?.scheduledFor.toISOString()).toBe(window.endsAt);
    expect(sent[0]?.payload).toMatchObject({
      to: { userId: maria.volunteer.userId, churchId },
      data: {
        assignmentId: row.assignmentId,
        leaderName: 'Ana Leader',
        reply: 'Stay with us',
      },
    });
  });

  it('treats a whitespace-only reply as absent', async () => {
    const { churchId, ministryId, maria, base, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: base.adminUserId, churchId });

    const response = await keep({
      ministryId,
      swapRequestId: row.id,
      body: { reply: '   ' },
    });

    expect(response.statusCode).toBe(200);
    expect((await statusOf(row.id))?.reply).toBeNull();
  });

  it('answers 401 unsigned and a concealed 404 for non-leaders and unknown requests, changing nothing', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: null, churchId });
    expect((await keep({ ministryId, swapRequestId: row.id })).statusCode).toBe(
      401,
    );
    signInAs({ userId: maria.volunteer.userId, churchId });
    expect((await keep({ ministryId, swapRequestId: row.id })).statusCode).toBe(
      404,
    );
    signInAs({ userId: ana.volunteer.userId, churchId });
    expect(
      (
        await keep({
          ministryId,
          swapRequestId: '99999999-9999-4999-8999-999999999999',
        })
      ).statusCode,
    ).toBe(404);
    expect((await statusOf(row.id))?.status).toBe('open');
    expect(await outbox()).toHaveLength(0);
  });

  it('refuses a closed or Shift-expired request with 409 SWAP_REQUEST_NOT_OPEN and no N8', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const closed = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    await db
      .update(swapRequest)
      .set({ status: 'covered' })
      .where(eq(swapRequest.id, closed.id));
    const started = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: -1,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });

    for (const id of [closed.id, started.id]) {
      const response = await keep({ ministryId, swapRequestId: id });
      expect(response.statusCode).toBe(409);
      expect(response.json().error).toBe('SWAP_REQUEST_NOT_OPEN');
    }
    expect((await statusOf(started.id))?.status).toBe('open');
    expect(await outbox()).toHaveLength(0);
  });

  it('lets concurrent keeps produce one kept transition and one N8', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });

    const responses = await Promise.all([
      keep({ ministryId, swapRequestId: row.id, body: { reply: 'a' } }),
      keep({ ministryId, swapRequestId: row.id, body: { reply: 'b' } }),
    ]);

    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await outbox()).toHaveLength(1);
  });

  it('loses to a covered close that commits first: 409, no N8', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    // The covered close is the same conditional close the Assignment actions run.
    await new DrizzleSwapRequestRepository({ db }).closeOpenByAssignment({
      churchId: churchId as never,
      assignmentId: row.assignmentId as never,
      status: 'covered',
    });

    const response = await keep({ ministryId, swapRequestId: row.id });

    expect(response.statusCode).toBe(409);
    expect((await statusOf(row.id))?.status).toBe('covered');
    expect(await outbox()).toHaveLength(0);
  });

  it('answers 409 for a request closed by a cover that removed its Assignment', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    await db
      .update(swapRequest)
      .set({ status: 'covered' })
      .where(eq(swapRequest.id, row.id));
    await db.delete(assignment).where(eq(assignment.id, row.assignmentId));
    signInAs({ userId: ana.volunteer.userId, churchId });

    const response = await keep({ ministryId, swapRequestId: row.id });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_NOT_OPEN');
    expect(await outbox()).toHaveLength(0);
  });

  it('has one outcome when a keep races a cover that removes the Assignment', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    signInAs({ userId: ana.volunteer.userId, churchId });
    // The cover is the Assignment removal's transaction: conditional close, then delete.
    const cover = db.transaction(async (tx) => {
      await tx
        .update(swapRequest)
        .set({ status: 'covered' })
        .where(and(eq(swapRequest.id, row.id), eq(swapRequest.status, 'open')));
      await tx.delete(assignment).where(eq(assignment.id, row.assignmentId));
    });

    const [response] = await Promise.all([
      keep({ ministryId, swapRequestId: row.id }),
      cover,
    ]);

    const final = (await statusOf(row.id))?.status;
    if (response.statusCode === 200) {
      expect(final).toBe('kept');
      expect(await outbox()).toHaveLength(1);
    } else {
      expect(response.statusCode).toBe(409);
      expect(final).toBe('covered');
      expect(await outbox()).toHaveLength(0);
    }
  });

  it("keeps inside one transaction's connection", async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    // One connection, held by the keep's transaction: any read outside it times out.
    const pool = new pg.Pool({
      connectionString: getIntegrationDatabaseUrl(),
      max: 1,
      connectionTimeoutMillis: 2_000,
    });
    try {
      await makeManager(drizzle(pool, { schema })).keep({
        churchId: churchId as never,
        userId: ana.volunteer.userId as never,
        ministryId: ministryId as never,
        swapRequestId: row.id as never,
      });
    } finally {
      await pool.end();
    }
    expect((await statusOf(row.id))?.status).toBe('kept');
  });

  it('rolls back the close when the N8 enqueue fails', async () => {
    const { churchId, ministryId, maria, ana, requestOn } = await seedGraph();
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
    });
    const manager = makeManager();
    vi.spyOn(ChurchNotifications.prototype, 'enqueue').mockRejectedValueOnce(
      new Error('outbox down'),
    );

    await expect(
      manager.keep({
        churchId: churchId as never,
        userId: ana.volunteer.userId as never,
        ministryId: ministryId as never,
        swapRequestId: row.id as never,
      }),
    ).rejects.toThrow('outbox down');

    expect((await statusOf(row.id))?.status).toBe('open');
    expect(await outbox()).toHaveLength(0);
  });
});

const undo = ({
  ministryId,
  swapRequestId,
  undoKey,
}: {
  ministryId: string;
  swapRequestId: string;
  undoKey: string;
}) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/swap-requests/${swapRequestId}/undo`,
    payload: { undoKey },
  });

describe('Undo a kept swap request', () => {
  /** An open request with a reason and Ana's mark, kept by Ana with a reply. */
  async function keptByAna() {
    const graph = await seedGraph();
    const { churchId, ministryId, maria, ana, requestOn } = graph;
    const row = await requestOn({
      volunteerId: maria.volunteer.id,
      startOffsetHours: 24,
      note: 'Vou viajar com a família',
    });
    await db
      .update(swapRequest)
      .set({
        lookingBy: ana.volunteer.userId,
        lookingSince: new Date('2030-01-01T10:00:00.000Z'),
      })
      .where(eq(swapRequest.id, row.id));
    const before = await statusOf(row.id);
    signInAs({ userId: ana.volunteer.userId, churchId });
    const kept = await keep({
      ministryId,
      swapRequestId: row.id,
      body: { reply: 'Preciso de você' },
    });
    expect(kept.statusCode).toBe(200);
    const window = kept.json() as { undoKey: string; endsAt: string };
    return { ...graph, row, before, window };
  }

  const expectStillKept = async (id: string) => {
    expect((await statusOf(id))?.status).toBe('kept');
    expect(await outbox()).toHaveLength(1);
  };

  it('reopens the request as it was, with reason, raise time and mark, sends nothing and audits it', async () => {
    const { ministryId, row, before, window } = await keptByAna();

    const response = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });

    expect(response.statusCode).toBe(204);
    expect(await statusOf(row.id)).toEqual(before);
    expect(await outbox()).toHaveLength(0);
    const audits = await db
      .select()
      .from(assignmentAudit)
      .where(eq(assignmentAudit.assignmentId, row.assignmentId));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'updated',
      correlationId: window.undoKey,
    });
  });

  it('can keep the reopened request again, under a new window', async () => {
    const { ministryId, row, window } = await keptByAna();
    await undo({ ministryId, swapRequestId: row.id, undoKey: window.undoKey });

    const again = await keep({ ministryId, swapRequestId: row.id });

    expect(again.statusCode).toBe(200);
    expect(again.json().undoKey).not.toBe(window.undoKey);
    await expectStillKept(row.id);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED once the window has ended, changing nothing', async () => {
    const { ministryId, row, window } = await keptByAna();
    setTestClock({ instant: window.endsAt as never });

    const response = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('UNDO_WINDOW_CLOSED');
    await expectStillKept(row.id);
  });

  it('is refused with 409 SWAP_REQUEST_CHANGED once the Shift has started inside the window, changing nothing', async () => {
    const { ministryId, row, window } = await keptByAna();
    const [kept] = await db
      .select({ shiftId: assignment.shiftId })
      .from(assignment)
      .where(eq(assignment.id, row.assignmentId));
    await db
      .update(schema.shift)
      .set({ startTime: new Date(Date.now() - 60_000) })
      .where(eq(schema.shift.id, kept?.shiftId as string));

    const response = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillKept(row.id);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED for another window’s key', async () => {
    const { ministryId, row } = await keptByAna();

    const response = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: '99999999-9999-4999-8999-999999999999',
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('UNDO_WINDOW_CLOSED');
    await expectStillKept(row.id);
  });

  it.each([
    ['moved to another spot', 'moved'],
    ['removed from the board', 'removed'],
    ['given another open request', 'reraised'],
  ] as const)('is refused with 409 SWAP_REQUEST_CHANGED once the Assignment was %s, changing nothing', async (_case, change) => {
    const { churchId, ministryId, row, window, ana, maria } = await keptByAna();
    const [current] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, row.assignmentId));
    const { assignmentLifecycle } = buildDrizzleAssignmentLifecycle({ db });
    await new DrizzleUnitOfWork({ db }).run(async (tx) => {
      const common = {
        churchId: churchId as never,
        assignmentId: row.assignmentId as never,
        actorId: ana.volunteer.userId as never,
        tx,
      };
      if (change === 'moved') {
        const lobby = await buildSector({
          db,
          churchId,
          ministryId,
          name: 'Recepção',
        });
        const other = await seedRequirement({
          churchId,
          sectorId: lobby.id,
          participationId: current?.participationId as string,
          shiftId: current?.shiftId as string,
          roleId: current?.roleId as string,
          peopleNeeded: 1,
        });
        await assignmentLifecycle.move({
          ...common,
          shiftRequirementId: other.id as never,
          wrapUp: null,
        });
      } else if (change === 'removed') {
        await assignmentLifecycle.remove(common);
      } else {
        await db.insert(swapRequest).values({
          churchId,
          assignmentId: row.assignmentId,
          status: 'open',
          note: 'Ainda não vou conseguir',
          raisedBy: maria.volunteer.userId,
        });
      }
    });

    const response = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_CHANGED');
    await expectStillKept(row.id);
  });

  it('is refused for anyone but the resolver: 403 for another leader, 404 for a non-leader', async () => {
    const { churchId, ministryId, row, window, base, maria } =
      await keptByAna();

    signInAs({ userId: base.adminUserId, churchId });
    const admin = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });
    signInAs({ userId: maria.volunteer.userId, churchId });
    const volunteer = await undo({
      ministryId,
      swapRequestId: row.id,
      undoKey: window.undoKey,
    });

    expect(admin.statusCode).toBe(403);
    expect(admin.json().error).toBe('FORBIDDEN');
    expect(volunteer.statusCode).toBe(404);
    await expectStillKept(row.id);
  });
});
