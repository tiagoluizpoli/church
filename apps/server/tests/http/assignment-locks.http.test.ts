import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  assignment,
  assignmentProposalApplication,
  availabilityCheck,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  outboxMessage,
  scheduleLastTold,
  session,
  shift,
  shiftRequirement,
  unavailableShift,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { env } from '@church/env/server';
import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { makeSignature } from 'better-auth/crypto';
import { and, eq, inArray, lt, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { DbMinistryManager } from '@/modules/core/application/db-ministry-manager';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { SectorId } from '@/modules/core/domain/branded-ids/sector-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { MinistryInUseError } from '@/modules/core/domain/errors/ministry-in-use';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { DbSchedulingAuthority } from '@/modules/scheduling/application/db-scheduling-authority';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { UpcomingAssignmentsError } from '@/modules/scheduling/domain/errors/upcoming-assignments';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleSchedulingMinistryRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-ministry.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildParticipationInclusions,
} from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import { buildVolunteerWithMembership } from '@/seeds/builders/volunteer';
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
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { ChurchAdminControllers } from '@/tests/test-support/church-admin-controllers';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import {
  createSchedulingManagers,
  type SchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

let app: FastifyTypedInstance;
let managers: SchedulingManagers;
let membershipManager: DbMinistryMembershipManager;
let ministryManager: DbMinistryManager;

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
  const notifications = new ChurchNotifications({
    schemas: schedulingNotificationRequestDataSchemas,
    churchIdentity: nullChurchIdentity,
    outboxRepository: new DrizzleOutboxRepository({ db }),
    namedFields: notificationNamedFields,
  });
  const coreNotifications = new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    churchIdentity: nullChurchIdentity,
    outboxRepository: new DrizzleOutboxRepository({ db }),
    namedFields: notificationNamedFields,
  });
  managers = createSchedulingManagers({ notifications });
  const authorityManager = new DbAuthorityManager({
    permissionCatalog,
    actorRepository,
    scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
    ministryRepository,
  });
  const authorityGuard = new AuthorityGuard({ manager: authorityManager });
  const schedulingAuthority = new DbSchedulingAuthority({
    ministryRepository: new DrizzleSchedulingMinistryRepository({ db }),
    authorityManager,
  });
  // Ends memberships and removes Roles while Apply races them.
  membershipManager = new DbMinistryMembershipManager({
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    authorityManager,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    membershipRepository: new DrizzleMinistryMembershipRepository({ db }),
    roleRepository: new DrizzleRoleRepository({ db }),
    membershipChanges: buildDrizzleMembershipChanges({ db, notifications }),
    notifications: coreNotifications,
    undoWindows: new UndoWindows({
      outboxRepository: new DrizzleOutboxRepository({ db }),
      config: appConfig,
    }),
    unitOfWork,
  });
  // Archives the Ministry while Apply races it.
  ministryManager = new DbMinistryManager({
    ministryRepo: ministryRepository,
    invitationRepo: new DrizzleMinistryInvitationRepository({
      db,
      config: appConfig,
    }),
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    unitOfWork,
    sectorRepo: {} as never,
    roleRepo: {} as never,
    servedModules: buildDrizzleServedModules({ db }),
  });
  const activeChurchResolver = new DbActiveChurchResolver({
    actorRepository,
    membershipRepository: new DrizzleChurchMembershipRepository({ db }),
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork,
  });
  // Move confirm races Assignment creation through the real routes.
  const adminController = new ChurchAdminControllers({
    sessionGateway: testSessionGateway(),
    // Edits a Cycle while Apply races it; Open is never called.
    cycleManager: new DbCycleManager({
      cycleRepository: new DrizzleCycleRepository({ db }),
      eventRepository: new DrizzlePlanningEventRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork,
      actuallyServesRepository: {} as never,
      calendarChanges: [],
      servedModules: [],
    }),
    eventTemplateManager: {} as never,
    usualSetupManager: {} as never,
    planningEventManager: new DbPlanningEventManager({
      cycleEventGenerator: new CycleEventGenerator(),
      calendarChanges: buildDrizzleCalendarChanges({ db, notifications }),
      cycleRepository: new DrizzleCycleRepository({ db }),
      eventRepository: new DrizzlePlanningEventRepository({ db }),
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
      templateRepository: new DrizzleEventTemplateRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork,
      eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db }),
    }),
    activeChurchResolver,
    setupProgressManager: {} as never,
    authorityGuard,
  });
  const controller = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...managers.participationModules,
    assignmentManager: managers.assignmentManager,
    activeChurchResolver,
    authorityGuard,
    schedulingAuthority,
    config: appConfig,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
      instance.register(adminController.registerRoutes.bind(adminController), {
        prefix: adminController.prefix,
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
  await resetSchedulingPhase3Db();
});

async function seedLockedAssignment() {
  const seed = await seedSchedulingPhase3Base();
  const token = randomUUID();
  await db.insert(session).values({
    id: randomUUID(),
    token,
    userId: seed.adminUserId,
    activeOrganizationId: seed.churchAId,
    expiresAt: new Date(Date.now() + 3_600_000),
  });
  const signature = await makeSignature(token, env.BETTER_AUTH_SECRET);
  const headers = { cookie: `better-auth.session_token=${token}.${signature}` };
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
  const role = await seedRole({
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    name: 'Greeter',
  });
  const shift = await seedShift({
    churchId: seed.churchAId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    label: 'Morning',
    startTime: graph.eventTimeBlock.startTime,
    endTime: graph.eventTimeBlock.endTime,
  });
  const source = await seedRequirement({
    churchId: seed.churchAId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 2,
  });
  const sector = await buildSector({
    db,
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    name: 'Side Door',
  });
  const target = await seedRequirement({
    churchId: seed.churchAId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    sectorId: sector.id,
    peopleNeeded: 2,
  });
  const volunteers = [];
  for (const name of ['Original', 'Replacement']) {
    volunteers.push(
      await buildVolunteerWithMembership({
        db,
        churchId: seed.churchAId,
        ministryId: seed.ministryAId,
        name,
        email: `${randomUUID()}@test.com`,
        roleIds: [role.id],
      }),
    );
  }
  const [original, replacement] = volunteers;
  if (!original || !replacement) throw new Error('Missing Volunteer fixture');
  const current = await buildAssignment({
    db,
    churchId: seed.churchAId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    volunteerId: original.volunteer.id,
    shiftRequirementId: source.id,
    status: 'pending',
  });
  setTestClock({ instant: parseInstant({ value: '2026-08-02T08:59:59Z' }) });
  return {
    ...seed,
    cycle,
    graph,
    shift,
    source,
    target,
    current,
    headers,
    replacementId: replacement.volunteer.id,
  };
}

it('reverting a replacement leaves only the replacement told at once to update, and recreating a placement leaves no unsent changes', async () => {
  const seed = await seedLockedAssignment();
  await db
    .update(ministryParticipation)
    .set({ state: 'assigning' })
    .where(eq(ministryParticipation.id, seed.graph.participation.id));
  const base = `/api/v1/assign/cycles/${seed.cycle.id}`;
  const query = `?ministryId=${seed.ministryAId}`;
  const publish = await app.inject({
    method: 'POST',
    url: `${base}/publish${query}`,
    headers: seed.headers,
    payload: { confirmBelowFull: true },
  });
  expect(publish.statusCode).toBe(200);
  const replace = async (id: string, volunteerId: string) =>
    app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${id}/reassign`,
      headers: seed.headers,
      payload: { volunteerId },
    });
  const first = await replace(seed.current.id, seed.replacementId);
  expect(first.statusCode).toBe(200);
  const second = await replace(
    first.json().assignment.id,
    seed.current.volunteerId,
  );
  expect(second.statusCode).toBe(200);
  // #1423: the replacement, never told before, was told at once by schedule
  // published, so taking the spot back is their one unsent change.
  const sentBefore = new Set(
    (await db.select().from(outboxMessage)).map(({ id }) => id),
  );
  const update = await app.inject({
    method: 'POST',
    url: `${base}/send-updates${query}`,
    headers: seed.headers,
  });
  expect(update.statusCode).toBe(200);
  expect(update.json()).toEqual({ notifiedCount: 1 });
  expect(
    (await db.select().from(outboxMessage))
      .filter(({ id }) => !sentBefore.has(id))
      .map(({ payload }) => payload),
  ).toEqual([
    expect.objectContaining({
      kind: 'schedule_updated',
      data: expect.objectContaining({
        changes: [expect.objectContaining({ kind: 'removed' })],
      }),
    }),
  ]);
  const beforeSnapshots = await db.select().from(scheduleLastTold);
  const beforeOutbox = await db.select().from(outboxMessage);
  const assertNoChanges = async () => {
    const read = await app.inject({
      method: 'GET',
      url: `${base}/builder${query}`,
      headers: seed.headers,
    });
    expect(read.statusCode).toBe(200);
    expect(read.json().affectedVolunteerCount).toBe(0);
    const send = await app.inject({
      method: 'POST',
      url: `${base}/send-updates${query}`,
      headers: seed.headers,
    });
    expect(send.statusCode).toBe(409);
    expect(send.json().error).toBe('NO_UNSENT_CHANGES');
    expect(await db.select().from(scheduleLastTold)).toEqual(beforeSnapshots);
    expect(await db.select().from(outboxMessage)).toEqual(beforeOutbox);
  };
  await assertNoChanges();
  const removed = await app.inject({
    method: 'DELETE',
    url: `/api/v1/assign/assignments/${second.json().assignment.id}`,
    headers: seed.headers,
  });
  expect(removed.statusCode).toBe(204);
  const recreated = await app.inject({
    method: 'POST',
    url: `/api/v1/assign/shifts/${seed.shift.id}/assignments`,
    headers: seed.headers,
    payload: {
      volunteerId: seed.current.volunteerId,
      shiftRequirementId: seed.source.id,
    },
  });
  expect(recreated.statusCode).toBe(201);
  await assertNoChanges();
});

it('refuses to hard-delete a cancelled Assignment kept for history', async () => {
  const seed = await seedLockedAssignment();
  await db
    .update(assignment)
    .set({ status: 'cancelled' })
    .where(eq(assignment.id, seed.current.id));
  const response = await app.inject({
    method: 'DELETE',
    url: `/api/v1/assign/assignments/${seed.current.id}`,
    headers: seed.headers,
  });
  expect(response.statusCode).toBe(409);
  expect(response.json()).toMatchObject({ error: 'ILLEGAL_STATE_TRANSITION' });
  expect(
    await db
      .select()
      .from(assignment)
      .where(eq(assignment.id, seed.current.id)),
  ).toEqual([expect.objectContaining({ status: 'cancelled' })]);
});

async function readBackendPid(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ pid: number }>(
    'SELECT pg_backend_pid() AS pid',
  );
  const pid = rows[0]?.pid;
  if (pid === undefined) throw new Error('Missing PostgreSQL backend id');
  return pid;
}

// Real PostgreSQL locks establish the interleaving; no timed delays or replaced collaborators.
async function waitForBlockedRequest(
  client: pg.Client,
  blockerPid: number,
  /** Stops waiting, answering undefined, once the request settled unblocked. */
  settled: () => boolean = () => false,
): Promise<number | undefined> {
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline) {
    if (settled()) return undefined;
    await client.query('SELECT pg_stat_clear_snapshot()');
    const result = await client.query<{ pid: number }>(
      `SELECT pid FROM pg_stat_activity WHERE wait_event_type = 'Lock'
       AND $1 = ANY(pg_blocking_pids(pid))`,
      [blockerPid],
    );
    if (result.rows[0]) return result.rows[0].pid;
  }
  throw new Error('HTTP mutation did not reach the expected PostgreSQL lock');
}

for (const mutation of ['create', 'move', 'reassign', 'remove'] as const) {
  it(`${mutation} refuses a Shift that starts while waiting for the participation lock`, async () => {
    const seed = await seedLockedAssignment();
    const blocker = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await blocker.connect();
    const requests: Promise<unknown>[] = [];
    try {
      await blocker.query('BEGIN');
      const blockerPid = await readBackendPid(blocker);
      await blocker.query(
        'SELECT id FROM ministry_participation WHERE id = $1 FOR UPDATE',
        [seed.graph.participation.id],
      );
      const response = app.inject({
        method:
          mutation === 'create'
            ? 'POST'
            : mutation === 'remove'
              ? 'DELETE'
              : 'PATCH',
        url:
          mutation === 'create'
            ? `/api/v1/assign/shifts/${seed.shift.id}/assignments`
            : `/api/v1/assign/assignments/${seed.current.id}${mutation === 'remove' ? '' : `/${mutation}`}`,
        headers: seed.headers,
        payload:
          mutation === 'create'
            ? {
                volunteerId: seed.replacementId,
                shiftRequirementId: seed.source.id,
              }
            : mutation === 'move'
              ? { shiftRequirementId: seed.target.id }
              : mutation === 'reassign'
                ? { volunteerId: seed.replacementId }
                : undefined,
      });
      // Start injection before waiting for PostgreSQL's externally observed lock.
      const pending = response.then((result) => result);
      requests.push(pending);
      await waitForBlockedRequest(blocker, blockerPid);
      setTestClock({
        instant: parseInstant({ value: '2026-08-02T09:00:00Z' }),
      });
      await blocker.query('COMMIT');
      const result = await pending;
      expect(result.statusCode).toBe(409);
      expect(result.json()).toMatchObject({ error: 'SHIFT_STARTED' });
      const board = await app.inject({
        method: 'GET',
        headers: seed.headers,
        url: `/api/v1/assign/cycles/${seed.cycle.id}/builder?ministryId=${seed.ministryAId}`,
      });
      expect(board.statusCode).toBe(200);
      expect(
        board.json().events[0].eventTimeBlocks[0].shifts[0].assignments,
      ).toEqual([
        expect.objectContaining({
          id: seed.current.id,
          shiftRequirementId: seed.source.id,
          volunteerId: seed.current.volunteerId,
        }),
      ]);
    } finally {
      await blocker.query('ROLLBACK');
      await Promise.allSettled(requests);
      await blocker.end();
    }
  });
}

it('reassign keeps the Sector committed by a concurrent successful move', async () => {
  const seed = await seedLockedAssignment();
  const blocker = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await blocker.connect();
  const pending: Promise<unknown>[] = [];
  try {
    await blocker.query('BEGIN');
    const blockerPid = await readBackendPid(blocker);
    // Hold the Assignment row so the real move pauses with its Participation lock held.
    await blocker.query('SELECT id FROM assignment WHERE id = $1 FOR UPDATE', [
      seed.current.id,
    ]);
    const move = app
      .inject({
        method: 'PATCH',
        url: `/api/v1/assign/assignments/${seed.current.id}/move`,
        headers: seed.headers,
        payload: { shiftRequirementId: seed.target.id },
      })
      .then((result) => result);
    pending.push(move);
    const movePid = await waitForBlockedRequest(blocker, blockerPid);
    if (movePid === undefined) throw new Error('Move never paused');
    const reassign = app
      .inject({
        method: 'PATCH',
        url: `/api/v1/assign/assignments/${seed.current.id}/reassign`,
        headers: seed.headers,
        payload: { volunteerId: seed.replacementId },
      })
      .then((result) => result);
    pending.push(reassign);
    await waitForBlockedRequest(blocker, movePid);
    await blocker.query('COMMIT');
    const moved = await move;
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toMatchObject({
      assignment: {
        id: seed.current.id,
        shiftRequirementId: seed.target.id,
      },
    });
    const reassigned = await reassign;
    expect(reassigned.statusCode).toBe(200);
    expect(reassigned.json()).toMatchObject({
      assignment: {
        volunteerId: seed.replacementId,
        shiftRequirementId: seed.target.id,
      },
    });
    const board = await app.inject({
      method: 'GET',
      headers: seed.headers,
      url: `/api/v1/assign/cycles/${seed.cycle.id}/builder?ministryId=${seed.ministryAId}`,
    });
    expect(board.statusCode).toBe(200);
    expect(
      board.json().events[0].eventTimeBlocks[0].shifts[0].assignments,
    ).toEqual([
      expect.objectContaining({
        id: reassigned.json().assignment.id,
        shiftRequirementId: seed.target.id,
        volunteerId: seed.replacementId,
      }),
    ]);
  } finally {
    await blocker.query('ROLLBACK');
    await Promise.allSettled(pending);
    await blocker.end();
  }
});

/** Every pair of active Assignments of one Volunteer whose Shifts strictly overlap. */
async function overlappingActivePairs() {
  const other = alias(assignment, 'other_assignment');
  const otherShift = alias(shift, 'other_shift');
  const active = ['draft', 'pending'] as const;
  return db
    .select({ left: assignment.id, right: other.id })
    .from(assignment)
    .innerJoin(shift, eq(shift.id, assignment.shiftId))
    .innerJoin(
      other,
      and(
        eq(other.volunteerId, assignment.volunteerId),
        ne(other.id, assignment.id),
      ),
    )
    .innerJoin(otherShift, eq(otherShift.id, other.shiftId))
    .where(
      and(
        inArray(assignment.status, [...active]),
        inArray(other.status, [...active]),
        lt(shift.startTime, otherShift.endTime),
        lt(otherShift.startTime, shift.endTime),
      ),
    );
}

/**
 * The Replacement serves the 2 August Shift that moves onto 9 August
 * 09:00–11:00, and is being added to the 9 August Shift at that same time:
 * a Shift outside the moved scope, whose Participation the move never locks.
 */
async function seedMoveRace() {
  const seed = await seedLockedAssignment();
  const later = await createSchedulingPhase3EventGraph({
    churchId: seed.churchAId,
    cycleId: seed.cycle.id,
    ministryId: seed.ministryAId,
    title: 'Next Sunday',
    start: new Date('2026-08-09T09:00:00Z'),
    end: new Date('2026-08-09T11:00:00Z'),
    status: 'scheduled',
  });
  const laterShift = await seedShift({
    churchId: seed.churchAId,
    participationId: later.participation.id,
    eventTimeBlockId: later.eventTimeBlock.id,
    label: 'Morning',
    startTime: later.eventTimeBlock.startTime,
    endTime: later.eventTimeBlock.endTime,
  });
  const laterRequirement = await seedRequirement({
    churchId: seed.churchAId,
    participationId: later.participation.id,
    shiftId: laterShift.id,
    roleId: seed.source.roleId,
    peopleNeeded: 1,
  });
  const moving = await buildAssignment({
    db,
    churchId: seed.churchAId,
    participationId: seed.graph.participation.id,
    shiftId: seed.shift.id,
    roleId: seed.source.roleId,
    volunteerId: seed.replacementId,
    shiftRequirementId: seed.source.id,
    status: 'pending',
  });
  return { ...seed, laterShift, laterRequirement, moving };
}

for (const [scope, first] of [
  ['event', 'move'],
  ['event', 'create'],
  ['eventTimeBlock', 'move'],
  ['eventTimeBlock', 'create'],
] as const) {
  it(`${scope} move confirm and Assignment creation never store an overlapping pair when ${first} goes first`, async () => {
    const seed = await seedMoveRace();
    const blocker = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await blocker.connect();
    const pending: Promise<unknown>[] = [];
    const confirmMove = () =>
      app
        .inject({
          method: 'POST',
          url: `/api/v1/admin/cycles/${seed.cycle.id}/events/${seed.graph.event.id}${
            scope === 'event'
              ? ''
              : `/event-time-blocks/${seed.graph.eventTimeBlock.id}`
          }/move`,
          headers: seed.headers,
          payload: { start: '2026-08-09T09:00:00.000Z' },
        })
        .then((result) => result);
    const createAssignment = () =>
      app
        .inject({
          method: 'POST',
          url: `/api/v1/assign/shifts/${seed.laterShift.id}/assignments`,
          headers: seed.headers,
          payload: {
            volunteerId: seed.replacementId,
            shiftRequirementId: seed.laterRequirement.id,
          },
        })
        .then((result) => result);
    try {
      await blocker.query('BEGIN');
      const blockerPid = await readBackendPid(blocker);
      // Real row locks pause the first request after it read what it decides
      // on: the move at its Shift write, the creation at its Assignment insert.
      await blocker.query(
        first === 'move'
          ? 'SELECT id FROM shift WHERE id = $1 FOR UPDATE'
          : 'SELECT id FROM shift_requirement WHERE id = $1 FOR UPDATE',
        [first === 'move' ? seed.shift.id : seed.laterRequirement.id],
      );
      const firstRequest =
        first === 'move' ? confirmMove() : createAssignment();
      pending.push(firstRequest);
      const firstPid = await waitForBlockedRequest(blocker, blockerPid);
      if (firstPid === undefined) throw new Error('First request never paused');
      const secondRequest =
        first === 'move' ? createAssignment() : confirmMove();
      pending.push(secondRequest);
      let secondSettled = false;
      void secondRequest.finally(() => {
        secondSettled = true;
      });
      // Queues behind the shared Church lock; without it the second request
      // commits here, deciding on the first one's uncommitted state.
      await waitForBlockedRequest(blocker, firstPid, () => secondSettled);
      await blocker.query('COMMIT');
      const [move, create] =
        first === 'move'
          ? [await firstRequest, await secondRequest]
          : [await secondRequest, await firstRequest];

      expect(move.statusCode).toBe(200);
      expect(await overlappingActivePairs()).toEqual([]);
      if (first === 'move') {
        // Created after the move: the moved Shift now overlaps the new one.
        expect(create.statusCode).toBe(409);
        expect(create.json()).toMatchObject({
          error: 'HARD_CONSTRAINT_VIOLATION',
          reason: 'DUPLICATE_ASSIGNMENT',
        });
        expect(move.json().withdrawn).toEqual([]);
      } else {
        // Created before the move: confirm withdraws the moved Assignment.
        expect(create.statusCode).toBe(201);
        expect(move.json().withdrawn).toEqual([
          expect.objectContaining({ assignmentId: seed.moving.id }),
        ]);
      }
    } finally {
      await blocker.query('ROLLBACK');
      await Promise.allSettled(pending);
      await blocker.end();
    }
  });
}

function confirmEventChange(
  seed: Awaited<ReturnType<typeof seedLockedAssignment>>,
  change: 'move' | 'edit',
  start: string,
) {
  const end = new Date(Date.parse(start) + 7_200_000).toISOString();
  return app
    .inject({
      method: 'POST',
      url: `/api/v1/admin/cycles/${seed.cycle.id}/events/${seed.graph.event.id}/${change}`,
      headers: seed.headers,
      payload:
        change === 'move'
          ? { start }
          : {
              start,
              end,
              eventTimeBlocks: [
                {
                  id: seed.graph.eventTimeBlock.id,
                  label: seed.graph.eventTimeBlock.label,
                  startTime: start,
                  endTime: end,
                },
              ],
            },
    })
    .then((result) => result);
}

for (const change of ['move', 'edit'] as const) {
  it(`${change} confirm waits for the Event's participation lock`, async () => {
    const seed = await seedLockedAssignment();
    const blocker = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await blocker.connect();
    const pending: Promise<unknown>[] = [];
    try {
      await blocker.query('BEGIN');
      const blockerPid = await readBackendPid(blocker);
      await blocker.query(
        'SELECT id FROM ministry_participation WHERE id = $1 FOR UPDATE',
        [seed.graph.participation.id],
      );
      let settled = false;
      const confirm = confirmEventChange(
        seed,
        change,
        '2026-08-02T10:00:00.000Z',
      ).finally(() => {
        settled = true;
      });
      pending.push(confirm);
      expect(
        await waitForBlockedRequest(blocker, blockerPid, () => settled),
      ).toBeDefined();
      await blocker.query('COMMIT');
      expect((await confirm).statusCode).toBe(200);
    } finally {
      await blocker.query('ROLLBACK');
      await Promise.allSettled(pending);
      await blocker.end();
    }
  });
}

it("a second move confirm of the same Event waits, then moves from the first one's result", async () => {
  const seed = await seedLockedAssignment();
  const blocker = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await blocker.connect();
  const pending: Promise<unknown>[] = [];
  try {
    await blocker.query('BEGIN');
    const blockerPid = await readBackendPid(blocker);
    // The first move pauses at its Shift write, holding the Church lock.
    await blocker.query('SELECT id FROM shift WHERE id = $1 FOR UPDATE', [
      seed.shift.id,
    ]);
    const first = confirmEventChange(seed, 'move', '2026-08-02T10:00:00.000Z');
    pending.push(first);
    const firstPid = await waitForBlockedRequest(blocker, blockerPid);
    if (firstPid === undefined) throw new Error('First move never paused');
    let secondSettled = false;
    const second = confirmEventChange(
      seed,
      'move',
      '2026-08-02T12:00:00.000Z',
    ).finally(() => {
      secondSettled = true;
    });
    pending.push(second);
    expect(
      await waitForBlockedRequest(blocker, firstPid, () => secondSettled),
    ).toBeDefined();
    await blocker.query('COMMIT');
    expect((await first).statusCode).toBe(200);
    expect((await second).statusCode).toBe(200);
  } finally {
    await blocker.query('ROLLBACK');
    await Promise.allSettled(pending);
    await blocker.end();
  }

  // Moved by 2h from the first move's 10:00, not by 3h from the original 09:00.
  const [moved] = await db
    .select({ start: shift.startTime, end: shift.endTime })
    .from(shift)
    .where(eq(shift.id, seed.shift.id));
  expect(moved).toEqual({
    start: new Date('2026-08-02T12:00:00.000Z'),
    end: new Date('2026-08-02T14:00:00.000Z'),
  });
});

type CancelScope = 'event' | 'eventTimeBlock';

function confirmCancel({
  seed,
  scope,
}: {
  seed: Awaited<ReturnType<typeof seedLockedAssignment>>;
  scope: CancelScope;
}) {
  const blockPath =
    scope === 'event'
      ? ''
      : `/event-time-blocks/${seed.graph.eventTimeBlock.id}`;
  return app
    .inject({
      method: 'POST',
      url: `/api/v1/admin/cycles/${seed.cycle.id}/events/${seed.graph.event.id}${blockPath}/cancel`,
      headers: seed.headers,
      // The suite's default locale is pt-BR.
      payload: { confirmation: 'cancelar' },
    })
    .then((result) => result);
}

function createReplacement(
  seed: Awaited<ReturnType<typeof seedLockedAssignment>>,
) {
  return app
    .inject({
      method: 'POST',
      url: `/api/v1/assign/shifts/${seed.shift.id}/assignments`,
      headers: seed.headers,
      payload: {
        volunteerId: seed.replacementId,
        shiftRequirementId: seed.source.id,
      },
    })
    .then((result) => result);
}

/** The Shift's places; every one these tests write is held by a Person. */
async function shiftAssignmentRows(shiftId: string) {
  const rows = await db
    .select({ volunteerId: assignment.volunteerId, status: assignment.status })
    .from(assignment)
    .where(eq(assignment.shiftId, shiftId));
  return rows.map(({ volunteerId, status }) => {
    if (volunteerId === null)
      throw new Error(`A place on Shift ${shiftId} has no Person`);
    return { volunteerId, status };
  });
}

const cancelledRefusal = {
  event: { error: 'EVENT_CANCELLED', message: m.error_event_cancelled() },
  eventTimeBlock: {
    error: 'EVENT_TIME_BLOCK_CANCELLED',
    message: m.error_event_time_block_cancelled(),
  },
} as const;

for (const scope of ['event', 'eventTimeBlock'] as const) {
  for (const mutation of ['create', 'reassign'] as const) {
    it(`${mutation} refuses a Shift whose ${scope} is cancelled`, async () => {
      const seed = await seedLockedAssignment();
      const cancelled = await confirmCancel({ seed, scope });
      expect(cancelled.statusCode).toBe(200);
      const before = await shiftAssignmentRows(seed.shift.id);

      const result =
        mutation === 'create'
          ? await createReplacement(seed)
          : await app.inject({
              method: 'PATCH',
              url: `/api/v1/assign/assignments/${seed.current.id}/reassign`,
              headers: seed.headers,
              payload: { volunteerId: seed.replacementId },
            });

      expect(result.statusCode).toBe(409);
      expect(result.json()).toMatchObject(cancelledRefusal[scope]);
      expect(await shiftAssignmentRows(seed.shift.id)).toEqual(before);
    });
  }

  it(`a create waiting on ${scope} cancellation's Church lock refuses once it commits`, async () => {
    const seed = await seedLockedAssignment();
    const blocker = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await blocker.connect();
    const pending: Promise<unknown>[] = [];
    try {
      await blocker.query('BEGIN');
      const blockerPid = await readBackendPid(blocker);
      // Pauses confirm at its Assignment write, its Church lock held.
      await blocker.query(
        'SELECT id FROM assignment WHERE id = $1 FOR UPDATE',
        [seed.current.id],
      );
      const cancel = confirmCancel({ seed, scope });
      pending.push(cancel);
      const cancelPid = await waitForBlockedRequest(blocker, blockerPid);
      if (cancelPid === undefined) throw new Error('Cancel never paused');
      const create = createReplacement(seed);
      pending.push(create);
      await waitForBlockedRequest(blocker, cancelPid);
      await blocker.query('COMMIT');

      expect((await cancel).statusCode).toBe(200);
      const created = await create;
      expect(created.statusCode).toBe(409);
      expect(created.json()).toMatchObject(cancelledRefusal[scope]);
      expect(await shiftAssignmentRows(seed.shift.id)).toEqual([
        { volunteerId: seed.current.volunteerId, status: 'cancelled' },
      ]);
    } finally {
      await blocker.query('ROLLBACK');
      await Promise.allSettled(pending);
      await blocker.end();
    }
  });
}

// ── Assignment proposal Apply (ADR 0013) ────────────────────────────────────

interface ReviewedPair {
  shiftRequirementId: string;
  volunteerId: string;
}

type LockedSeed = Awaited<ReturnType<typeof seedLockedAssignment>>;

interface ConfirmInput {
  seed: LockedSeed;
  volunteerId: string;
}

async function confirmAvailability({ seed, volunteerId }: ConfirmInput) {
  const [membership] = await db
    .select()
    .from(ministryMembership)
    .where(
      and(
        eq(ministryMembership.volunteerId, volunteerId),
        eq(ministryMembership.ministryId, seed.ministryAId),
      ),
    );
  if (!membership) throw new Error('Missing membership fixture');
  await buildAvailabilityCheck({
    db,
    churchId: seed.churchAId,
    cycleId: seed.cycle.id,
    ministryMembershipId: membership.id,
    state: 'confirmed',
  });
}

/** A reviewed proposal adding the confirmed Volunteers to the locked Shift. */
async function seedReviewedApply({ volunteers = 1 } = {}) {
  const seed = await seedLockedAssignment();
  await db
    .update(ministryParticipation)
    .set({ state: 'assigning' })
    .where(eq(ministryParticipation.id, seed.graph.participation.id));
  await confirmAvailability({ seed, volunteerId: seed.replacementId });
  if (volunteers > 1) {
    const third = await buildVolunteerWithMembership({
      db,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Third',
      email: `${randomUUID()}@test.com`,
      roleIds: [seed.source.roleId],
    });
    await confirmAvailability({ seed, volunteerId: third.volunteer.id });
  }
  const preview = await app.inject({
    method: 'GET',
    headers: seed.headers,
    url: `/api/v1/assign/cycles/${seed.cycle.id}/assignment-proposal?ministryId=${seed.ministryAId}`,
  });
  const { reviewToken, additions } = preview.json() as {
    reviewToken: string;
    additions: ReviewedPair[];
  };
  const pairs = additions.map(({ shiftRequirementId, volunteerId }) => ({
    shiftRequirementId,
    volunteerId,
  }));
  if (pairs.length !== volunteers) throw new Error('Unexpected proposal');
  const apply = (applicationKey: string) =>
    app
      .inject({
        method: 'POST',
        headers: seed.headers,
        url: `/api/v1/assign/cycles/${seed.cycle.id}/assignment-proposal/apply?ministryId=${seed.ministryAId}`,
        payload: { applicationKey, reviewToken, additions: pairs },
      })
      .then((result) => result);
  const createManually = (pair: ReviewedPair) =>
    app
      .inject({
        method: 'POST',
        headers: seed.headers,
        url: `/api/v1/assign/shifts/${seed.shift.id}/assignments`,
        payload: pair,
      })
      .then((result) => result);
  return { ...seed, pairs, apply, createManually };
}

async function activeShiftVolunteers(shiftId: string) {
  const rows = await db
    .select({ volunteerId: assignment.volunteerId })
    .from(assignment)
    .where(
      and(
        eq(assignment.shiftId, shiftId),
        inArray(assignment.status, ['draft', 'pending']),
      ),
    );
  return rows.map(({ volunteerId }) => volunteerId).sort();
}

async function waitForBlockedCount(
  client: pg.Client,
  blockerPid: number,
  count: number,
): Promise<void> {
  const deadline = performance.now() + 10_000;
  while (performance.now() < deadline) {
    await client.query('SELECT pg_stat_clear_snapshot()');
    const result = await client.query<{ blocked: number }>(
      `SELECT count(*)::int AS blocked FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND $1 = ANY(pg_blocking_pids(pid))`,
      [blockerPid],
    );
    if ((result.rows[0]?.blocked ?? 0) >= count) return;
  }
  throw new Error('Requests did not queue on the held Church lock');
}

interface ChurchLockRaceInput<T> {
  churchId: string;
  /** Started in order; each queues on the held Church lock before the next. */
  requests: (() => Promise<T>)[];
}

/** Holds the shared Church lock until every request queued, in order, behind it. */
async function raceBehindChurchLock<T>({
  churchId,
  requests,
}: ChurchLockRaceInput<T>): Promise<T[]> {
  const blocker = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await blocker.connect();
  const pending: Promise<T>[] = [];
  try {
    await blocker.query('BEGIN');
    const blockerPid = await readBackendPid(blocker);
    await blocker.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      churchId,
    ]);
    for (const request of requests) {
      pending.push(request());
      await waitForBlockedCount(blocker, blockerPid, pending.length);
    }
    await blocker.query('COMMIT');
    return await Promise.all(pending);
  } finally {
    await blocker.query('ROLLBACK');
    await Promise.allSettled(pending);
    await blocker.end();
  }
}

it('a double click queued behind the first Apply recovers its outcome instead of adding twice', async () => {
  const seed = await seedReviewedApply();
  const key = randomUUID();

  const [first, second] = await raceBehindChurchLock({
    churchId: seed.churchAId,
    requests: [() => seed.apply(key), () => seed.apply(key)],
  });

  expect(first?.statusCode).toBe(200);
  expect(first?.json().replayed).toBe(false);
  expect(second?.statusCode).toBe(200);
  expect(second?.json()).toEqual({ ...first?.json(), replayed: true });
  expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
    [seed.current.volunteerId, seed.replacementId].sort(),
  );
});

it('two Applies of one reviewed proposal under different keys add it once', async () => {
  const seed = await seedReviewedApply();

  const [first, second] = await raceBehindChurchLock({
    churchId: seed.churchAId,
    requests: [() => seed.apply(randomUUID()), () => seed.apply(randomUUID())],
  });

  expect(first?.statusCode).toBe(200);
  expect(second?.statusCode).toBe(409);
  expect(second?.json()).toMatchObject({ error: 'ASSIGNMENT_PROPOSAL_STALE' });
  expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
    [seed.current.volunteerId, seed.replacementId].sort(),
  );
});

for (const first of ['apply', 'manual'] as const) {
  it(`Apply and a competing manual Assignment never double-book when ${first} goes first`, async () => {
    const seed = await seedReviewedApply();
    const [pair] = seed.pairs;
    if (!pair) throw new Error('Missing reviewed pair');
    const apply = () => seed.apply(randomUUID());
    const manual = () => seed.createManually(pair);

    const [firstResult, secondResult] = await raceBehindChurchLock({
      churchId: seed.churchAId,
      requests: first === 'apply' ? [apply, manual] : [manual, apply],
    });

    if (first === 'apply') {
      expect(firstResult?.statusCode).toBe(200);
      expect(secondResult?.statusCode).toBe(409);
      expect(secondResult?.json()).toMatchObject({
        reason: 'DUPLICATE_ASSIGNMENT',
      });
    } else {
      expect(firstResult?.statusCode).toBe(201);
      expect(secondResult?.statusCode).toBe(409);
      expect(secondResult?.json()).toMatchObject({
        error: 'ASSIGNMENT_PROPOSAL_STALE',
      });
    }
    expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
      [seed.current.volunteerId, seed.replacementId].sort(),
    );
  });
}

it('rolls back every addition when a later write fails, and a retry then reports it stale', async () => {
  const seed = await seedReviewedApply({ volunteers: 2 });
  const [, laterPair] = seed.pairs;
  if (!laterPair) throw new Error('Missing second reviewed pair');
  const key = randomUUID();
  const blocker = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await blocker.connect();
  const pending: Promise<unknown>[] = [];
  try {
    await blocker.query('BEGIN');
    const blockerPid = await readBackendPid(blocker);
    // A writer outside the locks books the later Volunteer, uncommitted, so
    // Apply validates without it and then waits on the unique index while
    // inserting that pair, after its first addition is written.
    await blocker.query(
      `INSERT INTO assignment (church_id, participation_id, shift_id, volunteer_id, role_id, shift_requirement_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
      [
        seed.churchAId,
        seed.graph.participation.id,
        seed.shift.id,
        laterPair.volunteerId,
        seed.source.roleId,
        laterPair.shiftRequirementId,
      ],
    );
    const applying = seed.apply(key);
    pending.push(applying);
    await waitForBlockedRequest(blocker, blockerPid);
    await blocker.query('COMMIT');

    expect((await applying).statusCode).toBeGreaterThanOrEqual(400);
    expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
      [seed.current.volunteerId, laterPair.volunteerId].sort(),
    );
    expect(
      await db
        .select()
        .from(assignmentProposalApplication)
        .where(eq(assignmentProposalApplication.applicationKey, key)),
    ).toEqual([]);
    const retry = await seed.apply(key);
    expect(retry.statusCode).toBe(409);
    expect(retry.json()).toMatchObject({ error: 'ASSIGNMENT_PROPOSAL_STALE' });
  } finally {
    await blocker.query('ROLLBACK');
    await Promise.allSettled(pending);
    await blocker.end();
  }
});

// ── Apply against the other Schedule writers (#874) ─────────────────────────

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return promise.then(
    (value): Settled<T> => ({ ok: true, value }),
    (error: unknown): Settled<T> => ({ ok: false, error }),
  );
}

interface OwnerRaceInput<First, Second> {
  /** Runs in the blocker's open transaction: a row `first` meets after taking its own locks. */
  hold: (blocker: pg.Client) => Promise<unknown>;
  first: () => Promise<First>;
  second: () => Promise<Second>;
}

/**
 * `first` takes its locks, then pauses on the blocker's row. `second` must
 * queue on `first` itself, proving the two serialize, before the blocker
 * rolls back and both finish.
 */
async function raceBehindOwner<First, Second>({
  hold,
  first,
  second,
}: OwnerRaceInput<First, Second>): Promise<[First, Second]> {
  const blocker = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await blocker.connect();
  const pending: Promise<unknown>[] = [];
  try {
    await blocker.query('BEGIN');
    const blockerPid = await readBackendPid(blocker);
    await hold(blocker);
    const firstRun = first();
    pending.push(firstRun);
    const ownerPid = await waitForBlockedRequest(blocker, blockerPid);
    if (ownerPid === undefined)
      throw new Error('The first writer never paused');
    let secondSettled = false;
    const secondRun = second();
    pending.push(secondRun);
    const markSettled = () => {
      secondSettled = true;
    };
    secondRun.then(markSettled, markSettled);
    const queued = await waitForBlockedRequest(
      blocker,
      ownerPid,
      () => secondSettled,
    );
    if (queued === undefined)
      throw new Error(
        'The second writer finished without waiting on the first',
      );
    await blocker.query('ROLLBACK');
    return [await firstRun, await secondRun];
  } finally {
    await blocker.query('ROLLBACK');
    await Promise.allSettled(pending);
    await blocker.end();
  }
}

/** The reviewed proposal, plus what its competing writers need. */
async function seedMixedWriters() {
  const seed = await seedReviewedApply();
  const [pair] = seed.pairs;
  if (!pair) throw new Error('Missing reviewed pair');
  const [replacement] = await db
    .select({
      userId: volunteer.userId,
      membershipId: ministryMembership.id,
      checkId: availabilityCheck.id,
    })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .innerJoin(
      availabilityCheck,
      eq(availabilityCheck.ministryMembershipId, ministryMembership.id),
    )
    .where(eq(ministryMembership.volunteerId, seed.replacementId));
  if (!replacement) throw new Error('Missing replacement fixture');
  const memberId = randomUUID();
  await buildChurchMembership({
    db,
    churchId: seed.churchAId,
    userId: replacement.userId,
    accessLevel: 'member',
    id: memberId,
  });
  // A second Role, so removing the reviewed one leaves a valid Volunteer.
  const usher = await seedRole({
    churchId: seed.churchAId,
    ministryId: seed.ministryAId,
    name: 'Usher',
  });
  await db.insert(ministryMembershipRole).values({
    churchId: seed.churchAId,
    ministryMembershipId: replacement.membershipId,
    roleId: usher.id,
  });
  return { ...seed, ...replacement, pair, memberId, usherRoleId: usher.id };
}

type MixedSeed = Awaited<ReturnType<typeof seedMixedWriters>>;

interface AfterApplyInput {
  seed: MixedSeed;
  written: Settled<unknown>;
}

interface MixedWriter {
  /** A row the writer meets only after it holds the lock Apply also takes. */
  hold: (blocker: pg.Client, seed: MixedSeed) => Promise<unknown>;
  run: (seed: MixedSeed) => Promise<unknown>;
  /** Apply's refusal once this writer committed first. */
  applyRefusal: string;
  /** The writer's outcome once Apply committed first. */
  afterApply: (input: AfterApplyInput) => Promise<void>;
}

/** Lowers the reviewed requirement to what it already holds, in one same-spans Save. */
function lowerReviewedHeadcount(seed: MixedSeed) {
  const reviewsSource = seed.pair.shiftRequirementId === seed.source.id;
  return managers.participationModules.prepareManager.savePreparation({
    churchId: ChurchId.from(seed.churchAId),
    participationId: MinistryParticipationId.from(seed.graph.participation.id),
    eventTimeBlockId: EventTimeBlockId.from(seed.graph.eventTimeBlock.id),
    serves: true,
    shiftSplit: { kind: 'equal-n', n: 1 },
    headcounts: [
      {
        shiftIndex: 0,
        sectorId: SectorId.from(seed.source.sectorId),
        roleId: RoleId.from(seed.source.roleId),
        peopleNeeded: reviewsSource ? 1 : 2,
      },
      {
        shiftIndex: 0,
        sectorId: SectorId.from(seed.target.sectorId),
        roleId: RoleId.from(seed.target.roleId),
        peopleNeeded: reviewsSource ? 2 : 0,
      },
    ],
  });
}

async function requirementHeadcount(shiftRequirementId: string) {
  const [row] = await db
    .select({ peopleNeeded: shiftRequirement.peopleNeeded })
    .from(shiftRequirement)
    .where(eq(shiftRequirement.id, shiftRequirementId));
  return row?.peopleNeeded;
}

async function membershipStatus(membershipId: string) {
  const [row] = await db
    .select({ status: ministryMembership.status })
    .from(ministryMembership)
    .where(eq(ministryMembership.id, membershipId));
  return row?.status;
}

async function membershipRoleIds(membershipId: string) {
  const rows = await db
    .select({ roleId: ministryMembershipRole.roleId })
    .from(ministryMembershipRole)
    .where(eq(ministryMembershipRole.ministryMembershipId, membershipId));
  return rows.map(({ roleId }) => roleId).sort();
}

async function participationStateOf(participationId: string) {
  const [row] = await db
    .select({ state: ministryParticipation.state })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.id, participationId));
  return row?.state;
}

function expectUpcomingAssignmentsRefusal(written: Settled<unknown>) {
  expect(written.ok).toBe(false);
  if (written.ok) return;
  expect(written.error).toBeInstanceOf(UpcomingAssignmentsError);
}

const mixedWriters: Record<string, MixedWriter> = {
  "the Volunteer's Unavailable answer for the reviewed Shift": {
    // Answer holds the Schedule lock, then waits to lock its check.
    hold: (blocker, seed) =>
      blocker.query(
        'SELECT id FROM availability_check WHERE id = $1 FOR UPDATE',
        [seed.checkId],
      ),
    run: (seed) =>
      managers.volunteerManager.answerAvailabilityCheck({
        churchId: ChurchId.from(seed.churchAId),
        checkId: AvailabilityCheckId.from(seed.checkId),
        volunteerId: VolunteerId.from(seed.replacementId),
        shiftIds: [ShiftId.from(seed.shift.id)],
      }),
    applyRefusal: 'ASSIGNMENT_PROPOSAL_STALE',
    // Answering never removes an Assignment; the mark lands beside it.
    afterApply: async ({ seed, written }) => {
      expect(written.ok).toBe(true);
      const marks = await db
        .select({ shiftId: unavailableShift.shiftId })
        .from(unavailableShift)
        .where(eq(unavailableShift.availabilityCheckId, seed.checkId));
      expect(marks).toEqual([{ shiftId: seed.shift.id }]);
    },
  },
  "the end of the Volunteer's Ministry Membership": {
    // End holds the membership row, then waits to withdraw the check.
    hold: (blocker, seed) =>
      blocker.query(
        'SELECT id FROM availability_check WHERE id = $1 FOR UPDATE',
        [seed.checkId],
      ),
    run: (seed) =>
      membershipManager.endMinistryMembership({
        churchId: ChurchId.from(seed.churchAId),
        actorId: UserId.from(seed.adminUserId),
        memberId: seed.memberId,
        membershipId: seed.membershipId,
      }),
    applyRefusal: 'ASSIGNMENT_PROPOSAL_STALE',
    afterApply: async ({ seed, written }) => {
      expectUpcomingAssignmentsRefusal(written);
      expect(await membershipStatus(seed.membershipId)).toBe('active');
    },
  },
  "the removal of the Volunteer's reviewed Role": {
    // Removal holds the membership row, then waits to delete the Role.
    hold: (blocker, seed) =>
      blocker.query(
        `SELECT id FROM ministry_membership_role
         WHERE ministry_membership_id = $1 AND role_id = $2 FOR UPDATE`,
        [seed.membershipId, seed.source.roleId],
      ),
    run: (seed) =>
      membershipManager.setMinistryRoles({
        churchId: ChurchId.from(seed.churchAId),
        actorId: UserId.from(seed.adminUserId),
        memberId: seed.memberId,
        membershipId: seed.membershipId,
        roleIds: [RoleId.from(seed.usherRoleId)],
      }),
    applyRefusal: 'ASSIGNMENT_PROPOSAL_STALE',
    afterApply: async ({ seed, written }) => {
      expectUpcomingAssignmentsRefusal(written);
      expect(await membershipRoleIds(seed.membershipId)).toEqual(
        [seed.source.roleId, seed.usherRoleId].sort(),
      );
    },
  },
  'a Save lowering the reviewed headcount': {
    // Save holds the participation, then waits to lock the block's Shifts.
    hold: (blocker, seed) =>
      blocker.query('SELECT id FROM shift WHERE id = $1 FOR UPDATE', [
        seed.shift.id,
      ]),
    run: lowerReviewedHeadcount,
    applyRefusal: 'ASSIGNMENT_PROPOSAL_STALE',
    afterApply: async ({ seed, written }) => {
      expect(written.ok).toBe(false);
      if (written.ok) return;
      expect(written.error).toMatchObject({ code: 'HEADCOUNT_BELOW_ASSIGNED' });
      expect(await requirementHeadcount(seed.pair.shiftRequirementId)).toBe(2);
    },
  },
  Publish: {
    // Publish holds the Schedule lock, then waits to record what it told.
    hold: (blocker, seed) =>
      blocker.query(
        `INSERT INTO schedule_last_told (church_id, ministry_id, cycle_id, volunteer_id, assignments)
         VALUES ($1, $2, $3, $4, '[]')`,
        [
          seed.churchAId,
          seed.ministryAId,
          seed.cycle.id,
          seed.current.volunteerId,
        ],
      ),
    run: (seed) =>
      managers.participationModules.schedulePublisher.publishCycle({
        churchId: ChurchId.from(seed.churchAId),
        cycleId: CycleId.from(seed.cycle.id),
        ministryId: MinistryId.from(seed.ministryAId),
        userId: UserId.from(seed.adminUserId),
        confirmBelowFull: true,
      }),
    applyRefusal: 'SCHEDULE_ALREADY_PUBLISHED',
    // Publish counts and tells the Volunteer Apply added.
    afterApply: async ({ seed, written }) => {
      expect(written).toMatchObject({ ok: true, value: { published: true } });
      expect(await participationStateOf(seed.graph.participation.id)).toBe(
        'published',
      );
      const told = await db
        .select({ volunteerId: scheduleLastTold.volunteerId })
        .from(scheduleLastTold)
        .where(eq(scheduleLastTold.cycleId, seed.cycle.id));
      expect(told.map(({ volunteerId }) => volunteerId).sort()).toEqual(
        [seed.current.volunteerId, seed.replacementId].sort(),
      );
    },
  },
};

async function applicationRows(applicationKey: string) {
  return db
    .select()
    .from(assignmentProposalApplication)
    .where(eq(assignmentProposalApplication.applicationKey, applicationKey));
}

/** An uncommitted outcome row under Apply's key: Apply waits on it at its last write. */
function holdApplicationKey(
  blocker: pg.Client,
  seed: MixedSeed,
  applicationKey: string,
) {
  return blocker.query(
    `INSERT INTO assignment_proposal_application (church_id, application_key, cycle_id, ministry_id, review_token, additions, applied_by)
     VALUES ($1, $2, $3, $4, 'barrier', '[]', $5)`,
    [
      seed.churchAId,
      applicationKey,
      seed.cycle.id,
      seed.ministryAId,
      seed.adminUserId,
    ],
  );
}

for (const [writerName, writer] of Object.entries(mixedWriters)) {
  it(`Apply queued behind ${writerName} refuses and writes nothing`, async () => {
    const seed = await seedMixedWriters();
    const key = randomUUID();

    const [written, applied] = await raceBehindOwner({
      hold: (blocker) => writer.hold(blocker, seed),
      first: () => settle(writer.run(seed)),
      second: () => seed.apply(key),
    });

    expect(written).toMatchObject({ ok: true });
    expect(applied.statusCode).toBe(409);
    expect(applied.json()).toMatchObject({ error: writer.applyRefusal });
    expect(await activeShiftVolunteers(seed.shift.id)).toEqual([
      seed.current.volunteerId,
    ]);
    expect(await applicationRows(key)).toEqual([]);
  });

  it(`${writerName} queued behind Apply sees its Assignments`, async () => {
    const seed = await seedMixedWriters();
    const key = randomUUID();

    const [applied, written] = await raceBehindOwner({
      hold: (blocker) => holdApplicationKey(blocker, seed, key),
      first: () => seed.apply(key),
      second: () => settle(writer.run(seed)),
    });

    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({ replayed: false });
    expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
      [seed.current.volunteerId, seed.replacementId].sort(),
    );
    expect(await applicationRows(key)).toHaveLength(1);
    await writer.afterApply({ seed, written });
  });
}

// ── Apply against Ministry archive and the Church-lock writers (#946) ───────

function archiveMinistry(seed: MixedSeed) {
  return ministryManager.archive({
    churchId: ChurchId.from(seed.churchAId),
    ministryId: MinistryId.from(seed.ministryAId),
    callerId: UserId.from(seed.adminUserId),
  });
}

async function ministryArchivedAt(ministryId: string) {
  const [row] = await db
    .select({ deletedAt: ministry.deletedAt })
    .from(ministry)
    .where(eq(ministry.id, ministryId));
  return row?.deletedAt;
}

it('Apply queued behind Ministry archive refuses the archived Ministry and writes nothing', async () => {
  const seed = await seedMixedWriters();
  const key = randomUUID();
  // Every Event has ended, so archive passes its un-ended participation guard.
  setTestClock({ instant: parseInstant({ value: '2026-08-02T11:00:01Z' }) });

  const [archived, applied] = await raceBehindOwner({
    // Archive waits for the Ministry row; Apply then queues behind archive.
    hold: (blocker) =>
      blocker.query('SELECT id FROM ministry WHERE id = $1 FOR UPDATE', [
        seed.ministryAId,
      ]),
    first: () => settle(archiveMinistry(seed)),
    second: () => seed.apply(key),
  });

  expect(archived).toMatchObject({ ok: true });
  expect(await ministryArchivedAt(seed.ministryAId)).not.toBeNull();
  expect(applied.statusCode).toBe(404);
  expect(await activeShiftVolunteers(seed.shift.id)).toEqual([
    seed.current.volunteerId,
  ]);
  expect(await applicationRows(key)).toEqual([]);
});

it('Ministry archive queued behind Apply sees its participation and refuses', async () => {
  const seed = await seedMixedWriters();
  // Only a participation that serves a block blocks archiving (#1596).
  await buildParticipationInclusions({
    db,
    churchId: seed.churchAId,
    participationId: seed.graph.participation.id,
    eventTimeBlockIds: [seed.graph.eventTimeBlock.id],
  });
  const key = randomUUID();

  const [applied, archived] = await raceBehindOwner({
    // Apply waits at its Assignment insert, the Ministry share-locked. Its
    // outcome row cannot be held: that insert key-share locks the Ministry.
    hold: (blocker) =>
      blocker.query(
        'SELECT id FROM shift_requirement WHERE id = $1 FOR UPDATE',
        [seed.pair.shiftRequirementId],
      ),
    first: () => seed.apply(key),
    second: () => settle(archiveMinistry(seed)),
  });

  expect(applied.statusCode).toBe(200);
  expect(applied.json()).toMatchObject({ replayed: false });
  expect(await activeShiftVolunteers(seed.shift.id)).toEqual(
    [seed.current.volunteerId, seed.replacementId].sort(),
  );
  expect(archived.ok).toBe(false);
  if (!archived.ok) expect(archived.error).toBeInstanceOf(MinistryInUseError);
  expect(await ministryArchivedAt(seed.ministryAId)).toBeNull();
});

/** The Replacement already serves 9 August 09:00–11:00, where the reviewed Shift can move. */
async function seedChurchLockWriters() {
  const seed = await seedMixedWriters();
  const later = await createSchedulingPhase3EventGraph({
    churchId: seed.churchAId,
    cycleId: seed.cycle.id,
    ministryId: seed.ministryAId,
    title: 'Next Sunday',
    start: new Date('2026-08-09T09:00:00Z'),
    end: new Date('2026-08-09T11:00:00Z'),
    status: 'scheduled',
  });
  const laterShift = await seedShift({
    churchId: seed.churchAId,
    participationId: later.participation.id,
    eventTimeBlockId: later.eventTimeBlock.id,
    label: 'Morning',
    startTime: later.eventTimeBlock.startTime,
    endTime: later.eventTimeBlock.endTime,
  });
  const laterRequirement = await seedRequirement({
    churchId: seed.churchAId,
    participationId: later.participation.id,
    shiftId: laterShift.id,
    roleId: seed.source.roleId,
    peopleNeeded: 1,
  });
  await buildAssignment({
    db,
    churchId: seed.churchAId,
    participationId: later.participation.id,
    shiftId: laterShift.id,
    roleId: seed.source.roleId,
    volunteerId: seed.replacementId,
    shiftRequirementId: laterRequirement.id,
    status: 'pending',
  });
  return seed;
}

type InjectResult = Awaited<ReturnType<typeof createReplacement>>;

interface ChurchLockOutcome {
  seed: MixedSeed;
  applied: InjectResult;
  written: InjectResult;
}

interface ChurchLockWriter {
  run: (seed: MixedSeed) => Promise<InjectResult>;
  /** Both outcomes once the writer committed before Apply. */
  writerFirst: (outcome: ChurchLockOutcome) => Promise<void>;
  /** Both outcomes once Apply committed before the writer. */
  applyFirst: (outcome: ChurchLockOutcome) => Promise<void>;
}

async function sortedShiftAssignmentRows(shiftId: string) {
  return (await shiftAssignmentRows(shiftId)).sort((left, right) =>
    left.volunteerId.localeCompare(right.volunteerId),
  );
}

const churchLockWriters: Record<string, ChurchLockWriter> = {
  "a move confirm onto the Volunteer's other Shift": {
    run: (seed) =>
      app
        .inject({
          method: 'POST',
          url: `/api/v1/admin/cycles/${seed.cycle.id}/events/${seed.graph.event.id}/move`,
          headers: seed.headers,
          payload: { start: '2026-08-09T09:00:00.000Z' },
        })
        .then((result) => result),
    // The moved Shift now overlaps the Replacement's booking: Apply is stale.
    writerFirst: async ({ seed, applied, written }) => {
      expect(written.statusCode).toBe(200);
      expect(written.json().withdrawn).toEqual([]);
      expect(applied.statusCode).toBe(409);
      expect(applied.json()).toMatchObject({
        error: 'ASSIGNMENT_PROPOSAL_STALE',
      });
      expect(await activeShiftVolunteers(seed.shift.id)).toEqual([
        seed.current.volunteerId,
      ]);
    },
    // The move withdraws the Assignment Apply added, now double-booked.
    applyFirst: async ({ seed, applied, written }) => {
      expect(written.statusCode).toBe(200);
      expect(written.json().withdrawn).toEqual([
        expect.objectContaining({
          assignmentId: applied.json().additions[0].assignmentId,
        }),
      ]);
      expect(await activeShiftVolunteers(seed.shift.id)).toEqual([
        seed.current.volunteerId,
      ]);
    },
  },
  "a cancellation of the reviewed Shift's Event": {
    run: (seed) => confirmCancel({ seed, scope: 'event' }),
    writerFirst: async ({ seed, applied, written }) => {
      expect(written.statusCode).toBe(200);
      expect(applied.statusCode).toBe(409);
      expect(applied.json()).toMatchObject(cancelledRefusal.event);
      expect(await shiftAssignmentRows(seed.shift.id)).toEqual([
        { volunteerId: seed.current.volunteerId, status: 'cancelled' },
      ]);
    },
    // The cancellation cancels the Assignment Apply added too.
    applyFirst: async ({ seed, written }) => {
      expect(written.statusCode).toBe(200);
      expect(await sortedShiftAssignmentRows(seed.shift.id)).toEqual(
        [
          { volunteerId: seed.current.volunteerId, status: 'cancelled' },
          { volunteerId: seed.replacementId, status: 'cancelled' },
        ].sort((left, right) =>
          left.volunteerId.localeCompare(right.volunteerId),
        ),
      );
    },
  },
  "a cancellation of the reviewed Shift's time block": {
    run: (seed) => confirmCancel({ seed, scope: 'eventTimeBlock' }),
    writerFirst: async ({ seed, applied, written }) => {
      expect(written.statusCode).toBe(200);
      expect(applied.statusCode).toBe(409);
      expect(applied.json()).toMatchObject(cancelledRefusal.eventTimeBlock);
      expect(await shiftAssignmentRows(seed.shift.id)).toEqual([
        { volunteerId: seed.current.volunteerId, status: 'cancelled' },
      ]);
    },
    // The cancellation cancels the Assignment Apply added too.
    applyFirst: async ({ seed, written }) => {
      expect(written.statusCode).toBe(200);
      expect(await sortedShiftAssignmentRows(seed.shift.id)).toEqual(
        [
          { volunteerId: seed.current.volunteerId, status: 'cancelled' },
          { volunteerId: seed.replacementId, status: 'cancelled' },
        ].sort((left, right) =>
          left.volunteerId.localeCompare(right.volunteerId),
        ),
      );
    },
  },
};

for (const [writerName, writer] of Object.entries(churchLockWriters)) {
  it(`Apply queued behind ${writerName} on the Church lock sees it`, async () => {
    const seed = await seedChurchLockWriters();
    const key = randomUUID();

    const [written, applied] = await raceBehindChurchLock({
      churchId: seed.churchAId,
      requests: [() => writer.run(seed), () => seed.apply(key)],
    });
    if (!written || !applied) throw new Error('Missing race outcome');

    await writer.writerFirst({ seed, applied, written });
    expect(await overlappingActivePairs()).toEqual([]);
  });

  it(`${writerName} queued behind Apply on the Church lock sees its Assignments`, async () => {
    const seed = await seedChurchLockWriters();
    const key = randomUUID();

    const [applied, written] = await raceBehindChurchLock({
      churchId: seed.churchAId,
      requests: [() => seed.apply(key), () => writer.run(seed)],
    });
    if (!written || !applied) throw new Error('Missing race outcome');

    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({ replayed: false });
    await writer.applyFirst({ seed, applied, written });
    expect(await overlappingActivePairs()).toEqual([]);
  });
}
