import { appConfig } from '@church/app-config';
import {
  availabilityAsk,
  availabilityCheck,
  cycle,
  ministryMembership,
  ministryParticipation,
  outboxMessage,
  unavailableShift,
} from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { eq, inArray, sql } from 'drizzle-orm';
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
import { createFastify } from '@/main/fastify/setup';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import type { CycleBuilderResponse } from '@/modules/scheduling/api/dtos/cycle-builder.dto';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildAssignment } from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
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
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import { createRequestAuthorityGuard } from '@/tests/test-support/request-authority';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedRoleQualification,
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
const ROOT = '/api/v1/volunteer/availability-checks';

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const managers = createSchedulingManagers();
  const activeChurchResolver = new DbActiveChurchResolver({
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    membershipRepository: new DrizzleChurchMembershipRepository({ db }),
  });
  const controller = new VolunteerSchedulingController({
    authorityGuard: createRequestAuthorityGuard(),
    sessionGateway: testSessionGateway(),
    volunteerManager: managers.volunteerManager,
    activeChurchResolver,
  });
  const assignController = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...managers.participationModules,
    assignmentManager: managers.assignmentManager,
    activeChurchResolver,
    authorityGuard: {
      decidePermissionAnywhere: async () => ({ allowed: true }),
      decideMinistryPermission: async () => ({ allowed: true }),
    } as never,
    schedulingAuthority: {} as never,
    config: appConfig,
  });
  // The leader's answers panel, to see a late answer like any other.
  const prepareController = new PrepareControllers({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    prepareManager: {} as never,
    scheduleReadModel: {} as never,
    availabilityCheckManager: new DbAvailabilityCheckManager({
      participationRepository: new DrizzleMinistryParticipationRepository({
        db,
      }),
      availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({
        db,
      }),
      cycleRepository: new DrizzleCycleRepository({ db }),
      ministryRepository: new DrizzleMinistryRepository({
        db,
        reviewAnswers: [],
      }),
      churchRepository: new DrizzleChurchRepository({ db }),
      availabilityOpener: buildDrizzleAvailabilityOpener({ db }),
      notifications: {} as never,
      unitOfWork: new DrizzleUnitOfWork({ db }),
      config: appConfig,
    }),
    activeChurchResolver,
    authorityGuard: {
      decidePermissionAnywhere: async () => ({ allowed: true }),
      decideMinistryPermission: async () => ({ allowed: true }),
    } as never,
    schedulingAuthority: {} as never,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
      instance.register(
        prepareController.registerRoutes.bind(prepareController),
        { prefix: prepareController.prefix },
      );
      instance.register(
        assignController.registerRoutes.bind(assignController),
        { prefix: assignController.prefix },
      );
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
  setTestClock({ instant: parseInstant({ value: '2026-09-06T12:00:00Z' }) });
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function seedCheck() {
  const base = await seedSchedulingPhase3Base();
  const churchId = base.churchAId;
  const ministryId = base.ministryAId;
  const period = await createSchedulingPhase3Cycle({
    churchId,
    name: 'September',
    startDate: new Date('2026-09-01'),
    endDate: new Date('2026-09-30'),
    state: 'open',
  });
  const member = await seedVolunteerMembership({
    churchId,
    ministryId,
    name: 'Answering Volunteer',
    email: 'answering@test.com',
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: member.volunteer.userId,
    accessLevel: 'member',
  });
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  await seedRoleQualification({
    churchId,
    membershipId: member.membership.id,
    roleId: role.id,
  });
  const check = await buildAvailabilityCheck({
    db,
    churchId,
    cycleId: period.id,
    ministryMembershipId: member.membership.id,
    state: 'pending',
  });
  await db.insert(availabilityAsk).values({
    churchId,
    ministryId,
    cycleId: period.id,
    askedAt: new Date('2026-08-01'),
    answerBy: '2026-09-05',
  });
  getSession.mockResolvedValue({
    user: { id: member.volunteer.userId },
    session: { activeOrganizationId: churchId },
  } as never);
  return { base, churchId, ministryId, period, member, role, check };
}

async function seedAnswer() {
  const seeded = await seedCheck();
  const { churchId, ministryId, period, role } = seeded;
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId: period.id,
    title: 'Night Service',
    start: new Date('2026-09-07T01:00:00Z'),
    end: new Date('2026-09-07T02:00:00Z'),
    status: 'scheduled',
  });
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: new Date('2026-09-07T01:00:00Z'),
    endTime: new Date('2026-09-07T02:00:00Z'),
    label: 'Night',
  });
  const requirement = await seedRequirement({
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 1,
  });
  return { ...seeded, graph, shift, requirement };
}

describe('Volunteer answers through PostgreSQL', () => {
  it.each([
    { assignedAt: '2020-01-01T00:00:00Z', lateMark: true },
    { assignedAt: '2090-01-01T00:00:00Z', lateMark: false },
  ])('preserves the assignment ordering on repeated unchanged answers', async ({
    assignedAt,
    lateMark,
  }) => {
    const {
      churchId,
      ministryId,
      period,
      member,
      role,
      check,
      graph,
      shift,
      requirement,
    } = await seedAnswer();
    await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId: member.volunteer.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
      assignedAt: parseInstant({ value: assignedAt }),
    });
    const first = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [shift.id] },
    });
    expect(first.statusCode).toBe(200);
    const [mark] = await db
      .select()
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, check.id));
    for (let index = 0; index < 2; index++) {
      const saved = await app.inject({
        method: 'PUT',
        url: `${ROOT}/${check.id}/answer`,
        payload: { shiftIds: [shift.id] },
      });
      expect(saved.statusCode).toBe(200);
      expect(
        await db
          .select()
          .from(unavailableShift)
          .where(eq(unavailableShift.availabilityCheckId, check.id)),
      ).toEqual([mark]);
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/assign/cycles/${period.id}/builder?ministryId=${ministryId}`,
      });
      expect(response.statusCode, response.body).toBe(200);
      const body: CycleBuilderResponse = response.json();
      const shifts = body.events.flatMap((event) =>
        event.eventTimeBlocks.flatMap((block) => block.shifts),
      );
      expect(
        shifts.find((row) => row.shift.id === shift.id)?.assignments,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            volunteerId: member.volunteer.id,
            lateMark,
          }),
        ]),
      );
    }
  });

  it('replaces marks and confirms a pending check in one answer', async () => {
    const { check, shift, churchId } = await seedAnswer();
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: shift.id,
    });
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      state: 'confirmed',
      days: [{ shifts: [{ shiftId: shift.id, available: true }] }],
    });
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored?.state).toBe('confirmed');
    expect(stored?.confirmedAt).toBeInstanceOf(Date);
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });
  it.each([
    'shift',
    'day',
  ])('refuses filled published Shift marks (%s) with their ids and leaves the pending check untouched', async (mode) => {
    const { check, graph, shift, churchId, ministryId, role, requirement } =
      await seedAnswer();
    // A filled spot: an open one stays answerable to a not-confirmed check (#1463).
    const serving = await seedVolunteerMembership({
      churchId,
      ministryId,
      name: 'Serving Volunteer',
      email: 'serving@test.com',
    });
    await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId: serving.volunteer.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload:
        mode === 'shift'
          ? { shiftIds: [shift.id] }
          : { shiftIds: [], wholeDayDates: ['2026-09-06'] },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'SHIFT_PUBLISHED',
      shiftIds: [shift.id],
    });
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored).toMatchObject({ state: 'pending', confirmedAt: null });
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });

  it('refuses a Past-Cycle answer without changing its marks or confirmation', async () => {
    const { check, period, churchId, shift } = await seedAnswer();
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: shift.id,
    });
    await db
      .update(cycle)
      .set({ state: 'past' })
      .where(eq(cycle.id, period.id));
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('ILLEGAL_STATE_TRANSITION');
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored).toMatchObject({ state: 'pending', confirmedAt: null });
    const marks = await db.select().from(unavailableShift);
    expect(marks.map((mark) => mark.shiftId)).toEqual([shift.id]);
  });

  it.each([
    {},
    { shiftIds: 'invalid' },
    { shiftIds: [42] },
    { shiftIds: ['not-a-shift-id'] },
    { shiftIds: [], wholeDayDates: ['2026-02-30'] },
    { shiftIds: [], wholeDayDates: ['2026-09-06T00:00:00Z'] },
  ])('refuses malformed answers with 422: %j', async (payload) => {
    const { check } = await seedCheck();
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload,
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error).toBe('VALIDATION_ERROR');
  });

  it('expands CalendarDays in Church Timezone, replaces marks after the Deadline and keeps the first confirmation time silently', async () => {
    const { check, shift } = await seedAnswer();
    const initial = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [], wholeDayDates: ['2026-09-06'] },
    });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({
      state: 'confirmed',
      days: [{ shifts: [{ shiftId: shift.id, available: false }] }],
    });
    expect(initial.json().confirmedAt).toEqual(expect.any(String));
    const marked = await db.select().from(unavailableShift);
    expect(marked.map((mark) => mark.shiftId)).toEqual([shift.id]);
    // Still before the Shift ends: an ended Shift's mark is locked history.
    setTestClock({ instant: parseInstant({ value: '2026-09-06T23:00:00Z' }) });
    const edited = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toMatchObject({
      state: 'confirmed',
      confirmedAt: initial.json().confirmedAt,
      days: [{ shifts: [{ shiftId: shift.id, available: true }] }],
    });
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored?.confirmedAt?.toISOString()).toBe(initial.json().confirmedAt);
    expect(await db.select().from(unavailableShift)).toEqual([]);
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });

  it('keeps the mark on an ended Shift and ignores a new answer for one', async () => {
    const { check, shift } = await seedAnswer();
    const initial = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [shift.id] },
    });
    expect(initial.statusCode).toBe(200);
    // The Shift ended at 02:00Z on 2026-09-07.
    setTestClock({ instant: parseInstant({ value: '2026-09-07T02:00:00Z' }) });
    const cleared = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({
      days: [
        {
          date: '2026-09-06',
          state: 'past',
          shifts: [{ shiftId: shift.id, available: false, answerable: false }],
        },
      ],
      counts: { openDays: 0, pastDays: 1, publishedDays: 0, openShifts: 0 },
    });
    expect(
      (await db.select().from(unavailableShift)).map((mark) => mark.shiftId),
    ).toEqual([shift.id]);

    await db.delete(unavailableShift);
    const late = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [shift.id], wholeDayDates: ['2026-09-06'] },
    });
    expect(late.statusCode).toBe(200);
    expect(late.json()).toMatchObject({
      days: [{ shifts: [{ shiftId: shift.id, available: true }] }],
    });
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });

  it('preserves a published unavailable mark while editable marks change or are cleared', async () => {
    const { check, shift, graph, churchId, ministryId, period, role } =
      await seedAnswer();
    const editableGraph = await createSchedulingPhase3EventGraph({
      churchId,
      ministryId,
      cycleId: period.id,
      title: 'Editable Service',
      start: new Date('2026-09-08T12:00:00Z'),
      end: new Date('2026-09-08T14:00:00Z'),
      status: 'scheduled',
    });
    const editable = await seedShift({
      churchId,
      participationId: editableGraph.participation.id,
      eventTimeBlockId: editableGraph.eventTimeBlock.id,
      startTime: new Date('2026-09-08T12:00:00Z'),
      endTime: new Date('2026-09-08T14:00:00Z'),
      label: 'Editable',
    });
    await seedRequirement({
      churchId,
      participationId: editableGraph.participation.id,
      shiftId: editable.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const initial = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [shift.id] },
    });
    expect(initial.statusCode).toBe(200);
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    setTestClock({ instant: parseInstant({ value: '2026-09-08T12:00:00Z' }) });
    for (const editableMarks of [[editable.id], []]) {
      const response = await app.inject({
        method: 'PUT',
        url: `${ROOT}/${check.id}/answer`,
        payload: { shiftIds: editableMarks },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        state: 'confirmed',
        confirmedAt: initial.json().confirmedAt,
        days: [
          {
            state: 'past',
            shifts: [{ shiftId: shift.id, published: true, available: false }],
          },
          {
            state: 'open',
            shifts: [
              {
                shiftId: editable.id,
                published: false,
                available: editableMarks.length === 0,
              },
            ],
          },
        ],
      });
      const storedMarks = await db
        .select()
        .from(unavailableShift)
        .where(eq(unavailableShift.availabilityCheckId, check.id));
      expect(storedMarks.map((mark) => mark.shiftId).sort()).toEqual(
        [shift.id, ...editableMarks].sort(),
      );
      const [storedCheck] = await db
        .select()
        .from(availabilityCheck)
        .where(eq(availabilityCheck.id, check.id));
      expect(storedCheck?.confirmedAt?.toISOString()).toBe(
        initial.json().confirmedAt,
      );
      expect(await db.select().from(outboxMessage)).toEqual([]);
    }
  });

  it('rolls marks back when confirming fails in PostgreSQL', async () => {
    const { check, shift, churchId } = await seedAnswer();
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: shift.id,
    });
    await db.execute(
      sql`CREATE FUNCTION fail_answer_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected answer failure'; END $$`,
    );
    await db.execute(
      sql`CREATE TRIGGER fail_answer_confirmation BEFORE UPDATE ON availability_check FOR EACH ROW EXECUTE FUNCTION fail_answer_confirmation()`,
    );
    try {
      const response = await app.inject({
        method: 'PUT',
        url: `${ROOT}/${check.id}/answer`,
        payload: { shiftIds: [] },
      });
      expect(response.statusCode).toBe(500);
      const [stored] = await db
        .select()
        .from(availabilityCheck)
        .where(eq(availabilityCheck.id, check.id));
      expect(stored).toMatchObject({ state: 'pending', confirmedAt: null });
      const marks = await db.select().from(unavailableShift);
      expect(marks.map((mark) => mark.shiftId)).toEqual([shift.id]);
      expect(await db.select().from(outboxMessage)).toEqual([]);
    } finally {
      await db.execute(
        sql`DROP TRIGGER fail_answer_confirmation ON availability_check`,
      );
      await db.execute(sql`DROP FUNCTION fail_answer_confirmation()`);
    }
  });

  it('retains the scope refusal without marks or confirmation', async () => {
    const { check } = await seedCheck();
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: ['99999999-9999-4999-8999-999999999999'] },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('CROSS_MINISTRY_SCOPE');
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored).toMatchObject({ state: 'pending', confirmedAt: null });
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });

  it('keeps gatekeeper 401, 403 and private 404 refusals on answers', async () => {
    const { churchId, ministryId, check } = await seedCheck();
    const other = await seedVolunteerMembership({
      churchId,
      ministryId,
      name: 'Other Volunteer',
      email: 'other@test.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: other.volunteer.userId,
      accessLevel: 'member',
    });
    getSession.mockResolvedValue({
      user: { id: other.volunteer.userId },
      session: { activeOrganizationId: churchId },
    } as never);
    for (const id of [check.id, '99999999-9999-4999-8999-999999999999']) {
      const hidden = await app.inject({
        method: 'PUT',
        url: `${ROOT}/${id}/answer`,
        payload: { shiftIds: [] },
      });
      expect(hidden.statusCode).toBe(404);
      expect(hidden.json().error).toBe('NOT_FOUND');
    }
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date() })
      .where(eq(ministryMembership.id, other.membership.id));
    const inactive = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(inactive.statusCode).toBe(403);
    const plain = await buildUser({
      db,
      id: 'plain-member',
      name: 'Plain Member',
      email: 'plain@test.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: plain.id,
      accessLevel: 'member',
    });
    getSession.mockResolvedValue({
      user: { id: plain.id },
      session: { activeOrganizationId: churchId },
    } as never);
    const forbidden = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(forbidden.statusCode).toBe(403);
    getSession.mockResolvedValue(null as never);
    const signedOut = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(signedOut.statusCode).toBe(401);
  });
  it('deduplicates explicit and whole-day marks while replacing existing marks and confirming', async () => {
    const { check, shift } = await seedAnswer();
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: {
        shiftIds: [shift.id, shift.id],
        wholeDayDates: ['2026-09-06'],
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      state: 'confirmed',
      confirmedAt: '2026-09-06T12:00:00.000Z',
      days: [{ shifts: [{ shiftId: shift.id, available: false }] }],
    });
    const marks = await db.select().from(unavailableShift);
    expect(marks.map((mark) => mark.shiftId)).toEqual([shift.id]);
  });
  it('accepts concurrent answers with a single confirmation timestamp', async () => {
    const { check } = await seedCheck();
    const responses = await Promise.all([
      app.inject({
        method: 'PUT',
        url: `${ROOT}/${check.id}/answer`,
        payload: { shiftIds: [] },
      }),
      app.inject({
        method: 'PUT',
        url: `${ROOT}/${check.id}/answer`,
        payload: { shiftIds: [] },
      }),
    ]);
    expect(responses.map((response) => response.statusCode)).toEqual([
      200, 200,
    ]);
    expect(responses.map((response) => response.json().confirmedAt)).toEqual([
      '2026-09-06T12:00:00.000Z',
      '2026-09-06T12:00:00.000Z',
    ]);
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored?.confirmedAt?.toISOString()).toBe('2026-09-06T12:00:00.000Z');
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });
});

/**
 * A Schedule published with spots still unfilled: every check, confirmed or not,
 * stays answerable for its open-spot Shifts only (CONTEXT.md, AvailabilityCheck;
 * #1423, #1600).
 */
async function seedPublishedWithOpenSpot() {
  const seeded = await seedAnswer();
  const { churchId, ministryId, period, role, graph } = seeded;
  const filledGraph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId: period.id,
    title: 'Morning Service',
    start: new Date('2026-09-08T12:00:00Z'),
    end: new Date('2026-09-08T14:00:00Z'),
    status: 'scheduled',
  });
  const filled = await seedShift({
    churchId,
    participationId: filledGraph.participation.id,
    eventTimeBlockId: filledGraph.eventTimeBlock.id,
    startTime: new Date('2026-09-08T12:00:00Z'),
    endTime: new Date('2026-09-08T14:00:00Z'),
    label: 'Morning',
  });
  const filledRequirement = await seedRequirement({
    churchId,
    participationId: filledGraph.participation.id,
    shiftId: filled.id,
    roleId: role.id,
    peopleNeeded: 1,
  });
  const other = await seedVolunteerMembership({
    churchId,
    ministryId,
    name: 'Serving Volunteer',
    email: 'serving@test.com',
  });
  await buildAssignment({
    db,
    churchId,
    participationId: filledGraph.participation.id,
    shiftId: filled.id,
    volunteerId: other.volunteer.id,
    roleId: role.id,
    shiftRequirementId: filledRequirement.id,
    status: 'pending',
  });
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(
      inArray(ministryParticipation.id, [
        graph.participation.id,
        filledGraph.participation.id,
      ]),
    );
  return { ...seeded, filled, openSpot: seeded.shift };
}

interface CheckShiftsInput {
  checkId: string;
}

async function readCheckShifts({ checkId }: CheckShiftsInput) {
  const response = await app.inject({
    method: 'GET',
    url: `${ROOT}/${checkId}`,
  });
  expect(response.statusCode, response.body).toBe(200);
  const body: VolunteerCheckBody = response.json();
  return body.days.flatMap((day) => day.shifts);
}

interface VolunteerCheckBody {
  days: { shifts: { shiftId: string; answerable: boolean }[] }[];
}

describe('A check after publishing', () => {
  it('marks open-spot Shifts answerable and filled or started ones closed', async () => {
    const { check, filled, openSpot } = await seedPublishedWithOpenSpot();
    expect(await readCheckShifts({ checkId: check.id })).toEqual([
      expect.objectContaining({ shiftId: openSpot.id, answerable: true }),
      expect.objectContaining({ shiftId: filled.id, answerable: false }),
    ]);
    // The open-spot Shift started at 01:00Z on 2026-09-07 and is still running.
    setTestClock({ instant: parseInstant({ value: '2026-09-07T01:30:00Z' }) });
    expect(await readCheckShifts({ checkId: check.id })).toEqual([
      expect.objectContaining({ shiftId: openSpot.id, answerable: false }),
      expect.objectContaining({ shiftId: filled.id, answerable: false }),
    ]);
  });

  it('accepts an answer for an open-spot Shift, confirms the check, and keeps it open', async () => {
    const { check, openSpot, filled } = await seedPublishedWithOpenSpot();
    const late = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [openSpot.id] },
    });
    expect(late.statusCode, late.body).toBe(200);
    expect(late.json()).toMatchObject({
      state: 'confirmed',
      confirmedAt: '2026-09-06T12:00:00.000Z',
      counts: { openDays: 1, publishedDays: 1, openShifts: 1 },
    });
    expect(await readCheckShifts({ checkId: check.id })).toEqual([
      expect.objectContaining({
        shiftId: openSpot.id,
        available: false,
        answerable: true,
      }),
      expect.objectContaining({ shiftId: filled.id, answerable: false }),
    ]);
    const changed = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [openSpot.id, filled.id] },
    });
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({
      error: 'SHIFT_PUBLISHED',
      shiftIds: [filled.id],
    });
    const marks = await db.select().from(unavailableShift);
    expect(marks.map((mark) => mark.shiftId)).toEqual([openSpot.id]);
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });

  it.each([
    { mode: 'filled', clock: '2026-09-06T12:00:00Z' },
    { mode: 'started', clock: '2026-09-07T01:30:00Z' },
  ])('refuses an answer for a $mode Shift and leaves the check untouched', async ({
    mode,
    clock,
  }) => {
    const { check, filled, openSpot } = await seedPublishedWithOpenSpot();
    setTestClock({ instant: parseInstant({ value: clock }) });
    const closed = mode === 'filled' ? filled : openSpot;
    const response = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [closed.id] },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'SHIFT_PUBLISHED',
      shiftIds: [closed.id],
    });
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored).toMatchObject({ state: 'pending', confirmedAt: null });
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });

  it('lets a check confirmed before publishing offer for an open spot only', async () => {
    const { check, churchId, openSpot, filled } =
      await seedPublishedWithOpenSpot();
    const confirmedAt = new Date('2026-09-01T10:00:00Z');
    await db
      .update(availabilityCheck)
      .set({ state: 'confirmed', confirmedAt })
      .where(eq(availabilityCheck.id, check.id));
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: openSpot.id,
    });
    expect(await readCheckShifts({ checkId: check.id })).toEqual([
      expect.objectContaining({ shiftId: openSpot.id, answerable: true }),
      expect.objectContaining({ shiftId: filled.id, answerable: false }),
    ]);
    const refused = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [filled.id] },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: 'SHIFT_PUBLISHED',
      shiftIds: [filled.id],
    });
    const offered = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [] },
    });
    expect(offered.statusCode, offered.body).toBe(200);
    const [stored] = await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, check.id));
    expect(stored).toMatchObject({ state: 'confirmed', confirmedAt });
    expect(await db.select().from(unavailableShift)).toEqual([]);
  });

  it('shows a late answer on the board and in the leader answers like any other', async () => {
    const { check, openSpot, period, ministryId, member } =
      await seedPublishedWithOpenSpot();
    const late = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [openSpot.id] },
    });
    expect(late.statusCode, late.body).toBe(200);

    const answers = await app.inject({
      method: 'GET',
      url: `/api/v1/prepare/cycles/${period.id}/availability-status?ministryId=${ministryId}`,
    });
    expect(answers.statusCode, answers.body).toBe(200);
    expect(answers.json()).toMatchObject({
      asked: 1,
      confirmed: 1,
      counts: { pending: 0, available: 0, partial: 1, unavailable: 0 },
      statuses: [
        {
          volunteerId: member.volunteer.id,
          state: 'confirmed',
          confirmedAt: '2026-09-06T12:00:00.000Z',
          unavailableShiftCount: 1,
          shiftCount: 2,
        },
      ],
    });

    const board = await app.inject({
      method: 'GET',
      url: `/api/v1/assign/cycles/${period.id}/builder?ministryId=${ministryId}`,
    });
    expect(board.statusCode, board.body).toBe(200);
    const body: CycleBuilderResponse = board.json();
    const openRow = body.events
      .flatMap((event) =>
        event.eventTimeBlocks.flatMap((block) => block.shifts),
      )
      .find((row) => row.shift.id === openSpot.id);
    expect(
      openRow?.eligibleVolunteers.find(
        (person) => person.volunteerId === member.volunteer.id,
      ),
    ).toMatchObject({ answerState: 'unavailable' });
  });
});
