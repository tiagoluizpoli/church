import { appConfig } from '@church/app-config';
import * as schema from '@church/db';
import {
  accessGrant,
  assignment,
  ministryParticipation,
  outboxMessage,
  swapRequest,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { eq } from 'drizzle-orm';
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
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { SwapRequestController } from '@/modules/scheduling/api/controllers/swap-request-controller';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { DbSwapRequestManager } from '@/modules/scheduling/application/db-swap-request-manager';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleSwapRequestRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-swap-request.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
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
import { createRequestAuthorityGuard } from '@/tests/test-support/request-authority';
import {
  createSchedulingManagers,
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
const ROOT = '/api/v1/volunteer/assignments';

type ManagerDeps = ConstructorParameters<typeof DbSwapRequestManager>[0];

function makeManager(
  overrides: Partial<ManagerDeps> = {},
  database: typeof db = db,
) {
  const plainEventRepo = new DrizzleEventRepository({ db: database });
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
    eventRepo: plainEventRepo,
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
    ...overrides,
  });
}

/** The manager on its own one-connection pool: any read outside a held transaction times out. */
async function withOneConnectionManager(
  work: (manager: DbSwapRequestManager) => Promise<void>,
): Promise<void> {
  const pool = new pg.Pool({
    connectionString: getIntegrationDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 2_000,
  });
  try {
    await work(makeManager({}, drizzle(pool, { schema })));
  } finally {
    await pool.end();
  }
}

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const activeChurchResolver = new DbActiveChurchResolver({
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    membershipRepository: new DrizzleChurchMembershipRepository({ db }),
  });
  const controllers = [
    new SwapRequestController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      activeChurchResolver,
      swapRequestManager: makeManager(),
    }),
    new VolunteerSchedulingController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      volunteerManager: createSchedulingManagers().volunteerManager,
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

async function seedGraph({ year = 2030 }: { year?: number } = {}) {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const period = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Future',
    startDate: new Date(`${year}-10-01`),
    endDate: new Date(`${year}-10-31`),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId: period.id,
    title: 'Sunday Service',
    start: new Date(`${year}-10-13T13:00:00Z`),
    end: new Date(`${year}-10-13T15:00:00Z`),
    status: 'scheduled',
  });
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(eq(ministryParticipation.id, graph.participation.id));
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: new Date(`${year}-10-13T13:00:00Z`),
    endTime: new Date(`${year}-10-13T15:00:00Z`),
    label: 'Morning',
  });
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const requirement = await seedRequirement({
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 2,
  });
  const seedMember = async (name: string, email: string) => {
    const member = await seedVolunteerMembership({
      churchId,
      ministryId,
      name,
      email,
      ministryAccessLevel: 'volunteer',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: member.volunteer.userId,
      accessLevel: 'member',
    });
    return member;
  };
  const me = await seedMember('Maria Souza Lima', 'maria@test.com');
  const other = await seedMember('Joao Pereira', 'joao@test.com');
  const assign = (volunteerId: string) =>
    buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
  const mine = await assign(me.volunteer.id);
  const theirs = await assign(other.volunteer.id);
  getSession.mockResolvedValue({
    user: { id: me.volunteer.userId },
    session: { activeOrganizationId: churchId },
  } as never);
  return { churchId, graph, shift, me, mine, theirs };
}

const alertsFor = async (_churchId: string) =>
  (await db.select().from(outboxMessage)).filter(
    (row) => (row.payload as { kind?: string }).kind === 'swap_request',
  );

/** A reason that meets the minimum; tests about the reason pass their own. */
const REASON = 'Vou viajar com a família';

const raise = (id: string, body: object = { note: REASON }) =>
  app.inject({
    method: 'POST',
    url: `${ROOT}/${id}/swap-requests`,
    payload: body,
  });

describe('Raise a swap request', () => {
  it('stores one open request with the trimmed reason and leaves the Assignment untouched', async () => {
    const { mine, me } = await seedGraph();
    const response = await raise(mine.id, {
      note: '  Consulta médica no domingo  ',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      assignmentId: mine.id,
      status: 'open',
      note: 'Consulta médica no domingo',
    });
    const rows = await db.select().from(swapRequest);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      assignmentId: mine.id,
      status: 'open',
      raisedBy: me.volunteer.userId,
    });
    const [after] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, mine.id));
    expect(after).toMatchObject({ status: 'pending', id: mine.id });
  });

  it("raises and withdraws inside one transaction's connection", async () => {
    const { churchId, mine, me } = await seedGraph();
    const command = {
      churchId: ChurchId.from(churchId),
      userId: UserId.from(me.volunteer.userId),
      assignmentId: AssignmentId.from(mine.id),
    };
    await withOneConnectionManager(async (manager) => {
      await manager.raise({ ...command, note: REASON });
      await manager.withdraw(command);
    });
    const [row] = await db.select().from(swapRequest);
    expect(row?.status).toBe('withdrawn');
  });

  it('shows the raised reason on the detail read', async () => {
    const { mine } = await seedGraph();
    expect((await raise(mine.id)).statusCode).toBe(201);
    const detail = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });
    expect(detail.json().swapRequest).toMatchObject({
      status: 'open',
      note: REASON,
    });
  });

  it.each([
    ['missing', {}],
    ['blank', { note: '      ' }],
    ['under the minimum once trimmed', { note: '   123456789   ' }],
  ])('is 400 naming the minimum when the reason is %s, storing and alerting nothing', async (_case, body) => {
    const { mine, churchId } = await seedGraph();
    const { noteMinLength: min } = appConfig.swapRequest;
    expect(min).toBe(10);
    const response = await raise(mine.id, body);
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('SWAP_REQUEST_REASON_TOO_SHORT');
    expect(response.json().message).toContain(String(min));
    expect(await db.select().from(swapRequest)).toHaveLength(0);
    expect(await alertsFor(churchId)).toHaveLength(0);
  });

  it('accepts a reason of exactly the minimum once trimmed', async () => {
    const { mine } = await seedGraph();
    const response = await raise(mine.id, { note: '  1234567890  ' });
    expect(response.statusCode).toBe(201);
    expect(response.json().note).toBe('1234567890');
  });

  it('is 401 without a session', async () => {
    const { mine } = await seedGraph();
    getSession.mockResolvedValue(null);
    expect((await raise(mine.id)).statusCode).toBe(401);
  });

  it('is a concealed 404 for another Volunteer’s or an unknown Assignment', async () => {
    const { theirs } = await seedGraph();
    expect((await raise(theirs.id)).statusCode).toBe(404);
    expect(
      (await raise('99999999-9999-4999-8999-999999999999')).statusCode,
    ).toBe(404);
    expect(await db.select().from(swapRequest)).toHaveLength(0);
  });

  it('is a concealed 404 and stores nothing for a place a deleted account holds', async () => {
    const { mine } = await seedGraph();
    // The Person deleted their account: the place stays, held by nobody.
    await db
      .update(assignment)
      .set({ volunteerId: null })
      .where(eq(assignment.id, mine.id));
    expect((await raise(mine.id)).statusCode).toBe(404);
    expect(await db.select().from(swapRequest)).toHaveLength(0);
    expect(await alertsFor(mine.churchId)).toHaveLength(0);
  });

  it('is a concealed 404 and enqueues nothing when the Assignment is removed while the raise waits', async () => {
    const { mine, churchId } = await seedGraph();
    // A removal that holds the Assignment row until released.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const removal = db.transaction(async (tx) => {
      await tx.delete(assignment).where(eq(assignment.id, mine.id));
      locked();
      await held;
    });
    await lockTaken;
    const pending = raise(mine.id);
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await removal;
    const response = await pending;
    expect(response.statusCode).toBe(404);
    expect(await db.select().from(swapRequest)).toHaveLength(0);
    expect(await alertsFor(churchId)).toHaveLength(0);
  });

  it('is 403 MODULE_OFF and stores nothing when Volunteer Scheduling goes off while the raise waits', async () => {
    const { mine, churchId } = await seedGraph();
    // Holds the Assignment row, so the raise passes its guard with Scheduling on and waits.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await tx
        .select({ id: assignment.id })
        .from(assignment)
        .where(eq(assignment.id, mine.id))
        .for('update');
      locked();
      await held;
    });
    await lockTaken;
    const pending = raise(mine.id);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await db
      .update(schema.churchModule)
      .set({ isOn: false })
      .where(eq(schema.churchModule.churchId, churchId));
    release();
    await holder;
    const response = await pending;
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('MODULE_OFF');
    expect(await db.select().from(swapRequest)).toHaveLength(0);
  });

  it('is 409 SWAP_REQUEST_UNPUBLISHED when the Schedule is not published', async () => {
    const { mine, graph } = await seedGraph();
    await db
      .update(ministryParticipation)
      .set({ state: 'preparing' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    const response = await raise(mine.id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_UNPUBLISHED');
  });

  it('is 409 SWAP_REQUEST_SHIFT_STARTED once the Shift has started', async () => {
    const { mine } = await seedGraph({ year: 2020 });
    const response = await raise(mine.id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_SHIFT_STARTED');
  });

  it('answers an unpublished Schedule before a started Shift, and a started Shift before an open request', async () => {
    const { mine, graph, churchId, me } = await seedGraph({ year: 2020 });
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: mine.id,
      status: 'open',
      raisedBy: me.volunteer.userId,
    });
    const started = await raise(mine.id);
    expect(started.statusCode).toBe(409);
    expect(started.json().error).toBe('SWAP_REQUEST_SHIFT_STARTED');

    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    const unpublished = await raise(mine.id);
    expect(unpublished.statusCode).toBe(409);
    expect(unpublished.json().error).toBe('SWAP_REQUEST_UNPUBLISHED');
    expect(await db.select().from(swapRequest)).toHaveLength(1);
  });

  it('is 409 SWAP_REQUEST_ALREADY_OPEN for a second request', async () => {
    const { mine } = await seedGraph();
    expect((await raise(mine.id)).statusCode).toBe(201);
    const response = await raise(mine.id, { note: 'Outro motivo qualquer' });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_ALREADY_OPEN');
    expect(await db.select().from(swapRequest)).toHaveLength(1);
  });

  it('accepts a note of exactly the limit', async () => {
    const { mine } = await seedGraph();
    const { noteMaxLength } = appConfig.swapRequest;
    const note = 'x'.repeat(noteMaxLength);
    expect((await raise(mine.id, { note })).statusCode).toBe(201);
  });

  it('is 400 naming the limit when the note is too long', async () => {
    const { mine } = await seedGraph();
    const { noteMaxLength: max } = appConfig.swapRequest;
    const response = await raise(mine.id, { note: 'x'.repeat(max + 1) });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('SWAP_REQUEST_NOTE_TOO_LONG');
    expect(response.json().message).toContain(String(max));
    expect(await db.select().from(swapRequest)).toHaveLength(0);
  });
});

describe('The caller’s swap request state on the Assignment detail', () => {
  const detail = async (id: string) =>
    (await app.inject({ method: 'GET', url: `${ROOT}/${id}` })).json()
      .swapRequest;
  const closeAs = (status: string, reply?: string) =>
    db.update(swapRequest).set({ status, reply, closedAt: new Date() });

  it('is null when nothing was raised', async () => {
    const { mine } = await seedGraph();
    expect(await detail(mine.id)).toBeNull();
  });

  it.each([
    ['withdrawn', undefined],
    ['covered', undefined],
    ['kept', 'Please stay on'],
  ])('reports a %s request', async (status, reply) => {
    const { mine } = await seedGraph();
    await raise(mine.id);
    await closeAs(status, reply);
    expect(await detail(mine.id)).toMatchObject({
      status,
      note: REASON,
      reply: reply ?? null,
    });
  });

  it('carries only the request facts: no looking mark and nobody who resolved it', async () => {
    const { mine } = await seedGraph();
    const raised = (await raise(mine.id)).json();
    await closeAs('kept', 'Preciso de você');
    const [kept] = await db.select().from(swapRequest);
    expect(await detail(mine.id)).toEqual({
      id: raised.id,
      status: 'kept',
      note: REASON,
      reply: 'Preciso de você',
      raisedAt: raised.raisedAt,
      keptAt: kept?.closedAt?.toISOString(),
      lookingLeaderName: null,
    });
  });

  it('says when the earlier request was kept once the Volunteer asks again', async () => {
    const { mine } = await seedGraph();
    await raise(mine.id);
    await closeAs('kept', 'Preciso de você');
    const [kept] = await db.select().from(swapRequest);
    const again = await raise(mine.id, { note: 'Ainda não vou conseguir' });
    expect(again.statusCode).toBe(201);
    expect(await detail(mine.id)).toEqual({
      id: again.json().id,
      status: 'open',
      note: 'Ainda não vou conseguir',
      reply: null,
      raisedAt: again.json().raisedAt,
      keptAt: kept?.closedAt?.toISOString(),
      lookingLeaderName: null,
    });
  });

  it('still reads a kept request as sent until its undo window ends', async () => {
    const { mine } = await seedGraph();
    const raised = (await raise(mine.id)).json();
    await closeAs('kept', 'Preciso de você');
    await db.update(swapRequest).set({
      undoKey: '99999999-9999-4999-8999-999999999999',
      undoEndsAt: new Date(Date.now() + 60_000),
    });
    expect(await detail(mine.id)).toEqual({
      id: raised.id,
      status: 'open',
      note: REASON,
      reply: null,
      raisedAt: raised.raisedAt,
      keptAt: null,
      lookingLeaderName: null,
    });

    await db.update(swapRequest).set({ undoEndsAt: new Date(Date.now() - 1) });
    expect(await detail(mine.id)).toMatchObject({
      status: 'kept',
      reply: 'Preciso de você',
    });
  });

  it('has no kept time when no request was kept', async () => {
    const { mine } = await seedGraph();
    await raise(mine.id);
    expect((await detail(mine.id)).keptAt).toBeNull();
  });

  it('reads an open request as expired once its Shift has started, writing nothing', async () => {
    const { mine, me, churchId } = await seedGraph({ year: 2020 });
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: mine.id,
      status: 'open',
      raisedBy: me.volunteer.userId,
    });
    expect(await detail(mine.id)).toMatchObject({ status: 'expired' });
    const [row] = await db.select().from(swapRequest);
    expect(row?.status).toBe('open');
  });

  it('never carries the looking mark, on the raise answer or the detail read', async () => {
    const { mine } = await seedGraph();
    const raised = await raise(mine.id, { note: 'João' });
    await db
      .update(swapRequest)
      .set({ lookingBy: 'sched-admin-user', lookingSince: new Date() });
    const page = await app.inject({ method: 'GET', url: `${ROOT}/${mine.id}` });
    for (const body of [raised.body, page.body]) {
      expect(body).not.toMatch(/looking|sched-admin-user/i);
    }
  });

  it('never shows another Volunteer’s request', async () => {
    const { theirs } = await seedGraph();
    expect(
      (await app.inject({ method: 'GET', url: `${ROOT}/${theirs.id}` }))
        .statusCode,
    ).toBe(404);
  });
});

describe('N7 swap request alert enqueue', () => {
  const alerts = async () =>
    (await db.select().from(outboxMessage)).filter(
      (row) => (row.payload as { kind?: string }).kind === 'swap_request',
    );

  it('enqueues one outbox row for the leader, who is also a ChurchAdmin, with frozen facts', async () => {
    const { mine, churchId } = await seedGraph();
    const response = await raise(mine.id, { note: 'Consulta médica' });
    const rows = await alerts();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toMatchObject({
      to: { userId: 'sched-admin-user', churchId },
      data: {
        swapRequestId: response.json().id,
        volunteerName: 'Maria Souza Lima',
        note: 'Consulta médica',
        ministryName: 'Scheduling Ministry A',
        shift: {
          eventTitle: 'Sunday Service',
          roleName: 'Teacher',
          startsAt: '2030-10-13T13:00:00.000Z',
        },
      },
    });
  });

  it('alerts every ChurchAdmin, once each, when the Ministry has no leader', async () => {
    const { mine, churchId } = await seedGraph();
    await db.delete(accessGrant).where(eq(accessGrant.role, 'ministry-leader'));
    await buildUser({
      db,
      id: 'second-admin',
      name: 'Second',
      email: 's@t.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: 'second-admin',
      accessLevel: 'admin',
    });
    await raise(mine.id);
    const recipients = (await alerts()).map(
      (row) => (row.payload as { to: { userId: string } }).to.userId,
    );
    expect(recipients.sort()).toEqual(['sched-admin-user', 'second-admin']);
  });

  it('alerts only the leaders, not the other ChurchAdmins, when the Ministry has a leader', async () => {
    const { mine, churchId } = await seedGraph();
    await buildUser({
      db,
      id: 'second-admin',
      name: 'Second',
      email: 's@t.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: 'second-admin',
      accessLevel: 'admin',
    });
    await raise(mine.id);
    const recipients = (await alerts()).map(
      (row) => (row.payload as { to: { userId: string } }).to.userId,
    );
    expect(recipients).toEqual(['sched-admin-user']);
  });

  it('enqueues nothing when the raise is refused', async () => {
    const { theirs } = await seedGraph();
    await raise(theirs.id);
    expect(await alerts()).toHaveLength(0);
  });
});

const withdraw = (id: string) =>
  app.inject({ method: 'DELETE', url: `${ROOT}/${id}/swap-requests/current` });

describe('Withdraw a swap request', () => {
  it('closes the open request as withdrawn, leaves the Assignment alone and notifies nobody', async () => {
    const { mine, me } = await seedGraph();
    await raise(mine.id);
    const outboxBefore = await db.select().from(outboxMessage);
    const response = await withdraw(mine.id);
    expect(response.statusCode).toBe(204);
    const [row] = await db.select().from(swapRequest);
    expect(row).toMatchObject({
      status: 'withdrawn',
      closedBy: me.volunteer.userId,
    });
    expect(row?.closedAt).toBeInstanceOf(Date);
    const [after] = await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, mine.id));
    expect(after).toMatchObject({ status: 'pending' });
    expect(await db.select().from(outboxMessage)).toHaveLength(
      outboxBefore.length,
    );
    const detail = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });
    expect(detail.json().swapRequest?.status).not.toBe('open');
    // The Assignment can be raised on again.
    expect((await raise(mine.id)).statusCode).toBe(201);
  });

  it('is 409 SWAP_REQUEST_NOT_OPEN when already withdrawn or never raised', async () => {
    const { mine } = await seedGraph();
    expect((await withdraw(mine.id)).json().error).toBe(
      'SWAP_REQUEST_NOT_OPEN',
    );
    await raise(mine.id);
    await withdraw(mine.id);
    const response = await withdraw(mine.id);
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('SWAP_REQUEST_NOT_OPEN');
  });

  it('is 409 when the request was covered meanwhile', async () => {
    const { mine } = await seedGraph();
    await raise(mine.id);
    await db.update(swapRequest).set({ status: 'covered' });
    expect((await withdraw(mine.id)).statusCode).toBe(409);
    expect((await db.select().from(swapRequest))[0]?.status).toBe('covered');
  });

  it('is 409 when the request is closed between the read and the close', async () => {
    const { mine } = await seedGraph();
    await raise(mine.id);
    const real = new DrizzleSwapRequestRepository({ db });
    const racing = Object.create(real) as DrizzleSwapRequestRepository;
    // Another actor covers the request right after the withdraw read it open.
    racing.findOpenByAssignment = async (input) => {
      const open = await real.findOpenByAssignment(input);
      await db.update(swapRequest).set({ status: 'covered' });
      return open;
    };
    const manager = makeManager({ swapRequestRepo: racing });
    const [row] = await db.select().from(swapRequest);
    const { churchId, assignmentId, raisedBy } = row as typeof row & {
      raisedBy: string;
    };
    await expect(
      manager.withdraw({
        churchId: churchId as never,
        userId: raisedBy as never,
        assignmentId: assignmentId as never,
      }),
    ).rejects.toMatchObject({ code: 'SWAP_REQUEST_NOT_OPEN' });
    expect((await db.select().from(swapRequest))[0]?.status).toBe('covered');
  });

  it('is 401 unsigned and a concealed 404 for another Volunteer’s or unknown Assignment', async () => {
    const { mine, theirs } = await seedGraph();
    await raise(mine.id);
    expect((await withdraw(theirs.id)).statusCode).toBe(404);
    expect(
      (await withdraw('99999999-9999-4999-8999-999999999999')).statusCode,
    ).toBe(404);
    getSession.mockResolvedValue(null);
    expect((await withdraw(mine.id)).statusCode).toBe(401);
    expect((await db.select().from(swapRequest))[0]?.status).toBe('open');
  });
});
