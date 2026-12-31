import {
  availabilityAsk,
  availabilityCheck,
  cycle,
  ministryMembership,
  ministryParticipation,
} from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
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
import { createFastify } from '@/main/fastify/setup';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import { buildMinistryMembership } from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  schedulingTestPool,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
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
import { compareStatementCounts } from '@/tests/test-support/statement-count';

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
  const controller = new VolunteerSchedulingController({
    authorityGuard: createRequestAuthorityGuard(),
    sessionGateway: testSessionGateway(),
    volunteerManager: createSchedulingManagers().volunteerManager,
    activeChurchResolver: new DbActiveChurchResolver({
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      membershipRepository: new DrizzleChurchMembershipRepository({ db }),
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
  // Before every seeded Shift ends, so they stay answerable.
  setTestClock({ instant: parseInstant({ value: '2026-09-01T12:00:00Z' }) });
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

interface ServedShiftInput {
  churchId: string;
  ministryId: string;
  cycleId: string;
  role: { id: string };
  month?: string;
}

/** One answerable Shift of the Cycle needing the Role the Volunteer holds. */
async function seedServedShift({
  churchId,
  ministryId,
  cycleId,
  role,
  month = '09',
}: ServedShiftInput) {
  const start = new Date(`2026-${month}-06T12:00:00Z`);
  const end = new Date(`2026-${month}-06T14:00:00Z`);
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId,
    title: `Service ${month}`,
    start,
    end,
    status: 'scheduled',
  });
  const served = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: start,
    endTime: end,
    label: 'Morning',
  });
  await seedRequirement({
    churchId,
    participationId: graph.participation.id,
    shiftId: served.id,
    roleId: role.id,
    peopleNeeded: 1,
  });
  return served;
}

type FurtherCheckInput = Awaited<ReturnType<typeof seedCheck>> & {
  month: string;
};

/** A pending check of a later Cycle with its one Shift marked unavailable. */
async function seedFurtherCheck({
  churchId,
  ministryId,
  member,
  role,
  month,
}: FurtherCheckInput) {
  const period = await createSchedulingPhase3Cycle({
    churchId,
    name: `Month ${month}`,
    startDate: new Date(`2026-${month}-01`),
    endDate: new Date(`2026-${month}-28`),
    state: 'open',
  });
  const check = await buildAvailabilityCheck({
    db,
    churchId,
    cycleId: period.id,
    ministryMembershipId: member.membership.id,
    state: 'pending',
  });
  const served = await seedServedShift({
    churchId,
    ministryId,
    cycleId: period.id,
    role,
    month,
  });
  await buildUnavailableShift({
    db,
    churchId,
    availabilityCheckId: check.id,
    shiftId: served.id,
  });
}

describe('Volunteer availability reads through PostgreSQL', () => {
  it('returns the Schedule Deadline for each check in a single query, pending before confirmed, excluding Past Cycles', async () => {
    const { churchId, ministryId, period, member, check } = await seedCheck();
    await db
      .update(availabilityCheck)
      .set({
        state: 'confirmed',
        confirmedAt: new Date('2026-08-02T12:00:00Z'),
      })
      .where(eq(availabilityCheck.id, check.id));
    const next = await createSchedulingPhase3Cycle({
      churchId,
      name: 'October',
      startDate: new Date('2026-10-01'),
      endDate: new Date('2026-10-31'),
      state: 'open',
    });
    const pending = await buildAvailabilityCheck({
      db,
      churchId,
      cycleId: next.id,
      ministryMembershipId: member.membership.id,
      state: 'pending',
    });
    const past = await createSchedulingPhase3Cycle({
      churchId,
      name: 'Past',
      startDate: new Date('2026-07-01'),
      endDate: new Date('2026-07-31'),
      state: 'past-from-open',
    });
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId: past.id,
      ministryMembershipId: member.membership.id,
      state: 'pending',
    });
    // Observe real SQL, retaining the actual PostgreSQL execution.
    const queries = vi.spyOn(schedulingTestPool, 'query');
    const response = await app.inject({ method: 'GET', url: ROOT });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      checks: [
        {
          id: pending.id,
          cycleId: next.id,
          cycleName: 'October',
          ministryId,
          ministryName: 'Scheduling Ministry A',
          state: 'pending',
          totalShiftCount: 0,
          unavailableShiftCount: 0,
          openShiftCount: 0,
          answerBy: null,
        },
        {
          id: check.id,
          cycleId: period.id,
          cycleName: 'September',
          ministryId,
          ministryName: 'Scheduling Ministry A',
          state: 'confirmed',
          confirmedAt: '2026-08-02T12:00:00.000Z',
          totalShiftCount: 0,
          unavailableShiftCount: 0,
          openShiftCount: 0,
          answerBy: '2026-09-05',
        },
      ],
      counts: { total: 2, pending: 1, confirmed: 1 },
    });
    const deadlineQueries = queries.mock.calls.filter(([query]) =>
      JSON.stringify(query).includes('availability_ask'),
    );
    expect(deadlineQueries).toHaveLength(1);
  });
  it('adds Deadline, Past-Cycle read-only and per-Shift publication while showing newly created held-Role Shifts unmarked', async () => {
    const { churchId, ministryId, period, role, check, member } =
      await seedCheck();
    const graph = await createSchedulingPhase3EventGraph({
      churchId,
      ministryId,
      cycleId: period.id,
      title: 'Sunday Service',
      start: new Date('2026-09-06T12:00:00Z'),
      end: new Date('2026-09-06T14:00:00Z'),
      status: 'scheduled',
    });
    const held = await seedShift({
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-09-06T12:00:00Z'),
      endTime: new Date('2026-09-06T14:00:00Z'),
      label: 'Morning',
    });
    const heldRequirement = await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: held.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: held.id,
      volunteerId: member.volunteer.id,
      roleId: role.id,
      shiftRequirementId: heldRequirement.id,
      status: 'pending',
    });
    const secondHeldRole = await seedRole({
      churchId,
      ministryId,
      name: 'Helper',
    });
    await seedRoleQualification({
      churchId,
      membershipId: member.membership.id,
      roleId: secondHeldRole.id,
    });
    await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: held.id,
      roleId: secondHeldRole.id,
      peopleNeeded: 1,
    });
    const otherRole = await seedRole({ churchId, ministryId, name: 'Singer' });
    const irrelevant = await seedShift({
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-09-06T12:00:00Z'),
      endTime: new Date('2026-09-06T14:00:00Z'),
      label: 'Other Role',
    });
    await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: irrelevant.id,
      roleId: otherRole.id,
      peopleNeeded: 1,
    });
    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${check.id}`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: check.id,
      cycleId: period.id,
      cycleName: 'September',
      ministryId,
      ministryName: 'Scheduling Ministry A',
      state: 'pending',
      answerBy: '2026-09-05',
      readOnly: false,
      days: [
        {
          date: '2026-09-06',
          state: 'open',
          shifts: [
            {
              shiftId: held.id,
              eventId: graph.event.id,
              eventTitle: 'Sunday Service',
              startTime: '2026-09-06T12:00:00.000Z',
              endTime: '2026-09-06T14:00:00.000Z',
              label: 'Morning',
              available: true,
              published: false,
              // A draft schedule never reveals the Assignment.
              assigned: false,
              answerable: true,
            },
          ],
        },
      ],
      counts: { openDays: 1, pastDays: 0, publishedDays: 0, openShifts: 1 },
    });
    // Legacy marks for a Role no longer held do not inflate the read totals.
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: irrelevant.id,
    });
    const list = await app.inject({ method: 'GET', url: ROOT });
    expect(list.json().checks[0]).toMatchObject({
      totalShiftCount: 1,
      unavailableShiftCount: 0,
    });
    const saved = await app.inject({
      method: 'PUT',
      url: `${ROOT}/${check.id}/answer`,
      payload: { shiftIds: [held.id] },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().days).toMatchObject([
      { shifts: [{ shiftId: held.id, available: false }] },
    ]);
    const marked = await app.inject({ method: 'GET', url: ROOT });
    expect(marked.json().checks[0]).toMatchObject({
      totalShiftCount: 1,
      unavailableShiftCount: 1,
    });
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    const laterGraph = await createSchedulingPhase3EventGraph({
      churchId,
      ministryId,
      cycleId: period.id,
      title: 'Later Service',
      start: new Date('2026-09-13T12:00:00Z'),
      end: new Date('2026-09-13T14:00:00Z'),
      status: 'scheduled',
    });
    const later = await seedShift({
      churchId,
      participationId: laterGraph.participation.id,
      eventTimeBlockId: laterGraph.eventTimeBlock.id,
      startTime: new Date('2026-09-13T12:00:00Z'),
      endTime: new Date('2026-09-13T14:00:00Z'),
      label: 'Later',
    });
    await seedRequirement({
      churchId,
      participationId: laterGraph.participation.id,
      shiftId: later.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    await db
      .update(cycle)
      .set({ state: 'past' })
      .where(eq(cycle.id, period.id));
    const past = await app.inject({
      method: 'GET',
      url: `${ROOT}/${check.id}`,
    });
    expect(past.statusCode).toBe(200);
    expect(past.json()).toMatchObject({
      answerBy: '2026-09-05',
      readOnly: true,
      days: [
        {
          date: '2026-09-06',
          state: 'published',
          shifts: [
            {
              shiftId: held.id,
              available: false,
              published: true,
              assigned: true,
              answerable: false,
            },
          ],
        },
        {
          date: '2026-09-13',
          // A read-only check locks even its unpublished Shifts.
          state: 'published',
          shifts: [
            {
              shiftId: later.id,
              available: true,
              published: false,
              assigned: false,
              answerable: false,
            },
          ],
        },
      ],
      counts: { openDays: 0, pastDays: 0, publishedDays: 2, openShifts: 0 },
    });
  });

  it('orders pending checks by nearest Deadline, undated last, then Cycle start, with confirmed checks after, most recent Cycle first', async () => {
    const { churchId, ministryId, member, check } = await seedCheck();
    async function checkFor({
      name,
      startDate,
      answerBy,
      state,
    }: {
      name: string;
      startDate: string;
      answerBy: string | null;
      state: 'pending' | 'confirmed';
    }) {
      const period = await createSchedulingPhase3Cycle({
        churchId,
        name,
        startDate: new Date(startDate),
        endDate: new Date(startDate.replace(/-01$/, '-28')),
        state: 'open',
      });
      if (answerBy) {
        await db.insert(availabilityAsk).values({
          churchId,
          ministryId,
          cycleId: period.id,
          askedAt: new Date('2026-08-01'),
          answerBy,
        });
      }
      return buildAvailabilityCheck({
        db,
        churchId,
        cycleId: period.id,
        ministryMembershipId: member.membership.id,
        state,
      });
    }
    // Created out of order so insertion order cannot pass for the ORDER BY.
    const december = await checkFor({
      name: 'December',
      startDate: '2026-12-01',
      answerBy: null,
      state: 'pending',
    });
    const confirmed = await checkFor({
      name: 'January',
      startDate: '2027-01-01',
      answerBy: '2026-08-15',
      state: 'confirmed',
    });
    // A later Deadline would sort it last if answered checks followed the Deadline.
    const latestConfirmed = await checkFor({
      name: 'February',
      startDate: '2027-02-01',
      answerBy: '2026-08-20',
      state: 'confirmed',
    });
    const november = await checkFor({
      name: 'November',
      startDate: '2026-11-01',
      answerBy: null,
      state: 'pending',
    });
    const october = await checkFor({
      name: 'October',
      startDate: '2026-10-01',
      answerBy: '2026-09-03',
      state: 'pending',
    });

    const response = await app.inject({ method: 'GET', url: ROOT });

    expect(response.statusCode).toBe(200);
    expect(response.json().checks.map(({ id }: { id: string }) => id)).toEqual([
      october.id,
      check.id,
      november.id,
      december.id,
      latestConfirmed.id,
      confirmed.id,
    ]);
  });

  it('summarises each check from its own Ministry, Cycle and marks, whatever the number of checks', async () => {
    const seeded = await seedCheck();
    await seedServedShift({ ...seeded, cycleId: seeded.period.id });

    const { small, large } = await compareStatementCounts({
      app,
      requests: [
        { method: 'GET', url: ROOT },
        { method: 'GET', url: `${ROOT}?state=pending` },
      ],
      grow: async () => {
        for (const month of ['10', '11', '12']) {
          await seedFurtherCheck({ ...seeded, month });
        }
      },
    });

    expect(small[0]?.response.json().checks).toHaveLength(1);
    expect(
      large[0]?.response
        .json()
        .checks.map(
          (row: {
            cycleName: string;
            totalShiftCount: number;
            unavailableShiftCount: number;
          }) => [row.cycleName, row.totalShiftCount, row.unavailableShiftCount],
        ),
    ).toEqual([
      ['September', 1, 0],
      ['Month 10', 1, 1],
      ['Month 11', 1, 1],
      ['Month 12', 1, 1],
    ]);
    expect(large[1]?.response.json().checks).toHaveLength(4);
    expect(small.map(({ statements }) => statements)).toEqual([8, 8]);
    expect(large.map(({ statements }) => statements)).toEqual([8, 8]);
  });

  it('returns only the checks in the requested state, with counts over every state', async () => {
    const seeded = await seedCheck();
    await db
      .update(availabilityCheck)
      .set({
        state: 'confirmed',
        confirmedAt: new Date('2026-08-02T12:00:00Z'),
      })
      .where(eq(availabilityCheck.id, seeded.check.id));
    await seedFurtherCheck({ ...seeded, month: '10' });

    const all = await app.inject({ method: 'GET', url: ROOT });
    const [pendingRow, confirmedRow] = all.json().checks;
    const counts = { total: 2, pending: 1, confirmed: 1 };

    for (const [state, row] of [
      ['pending', pendingRow],
      ['confirmed', confirmedRow],
    ]) {
      const filtered = await app.inject({
        method: 'GET',
        url: `${ROOT}?state=${state}`,
      });
      expect(filtered.statusCode).toBe(200);
      expect(row.state).toBe(state);
      expect(filtered.json()).toEqual({ checks: [row], counts });
    }

    const unknown = await app.inject({
      method: 'GET',
      url: `${ROOT}?state=withdrawn`,
    });
    expect(unknown.statusCode).toBe(422);
  });

  it('keeps Deadlines scoped to each Ministry of the Cycle and hides another Church’s checks', async () => {
    const { base, churchId, period, member, check } = await seedCheck();
    const second = await buildMinistry({
      db,
      churchId,
      name: 'Second Ministry',
    });
    const membership = await buildMinistryMembership({
      db,
      churchId,
      ministryId: second.id,
      volunteerId: member.volunteer.id,
      ministryAccessLevel: 'volunteer',
      roleIds: [],
      teams: [],
    });
    const secondCheck = await buildAvailabilityCheck({
      db,
      churchId,
      cycleId: period.id,
      ministryMembershipId: membership.id,
    });
    await db.insert(availabilityAsk).values({
      churchId,
      ministryId: second.id,
      cycleId: period.id,
      askedAt: new Date('2026-08-01'),
      answerBy: '2026-09-10',
    });
    const foreignCycle = await createSchedulingPhase3Cycle({
      churchId: base.churchBId,
      name: 'Foreign Cycle',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-09-30'),
      state: 'open',
    });
    const foreign = await seedVolunteerMembership({
      churchId: base.churchBId,
      ministryId: base.ministryBId,
      name: 'Foreign Volunteer',
      email: 'foreign@test.com',
    });
    const foreignCheck = await buildAvailabilityCheck({
      db,
      churchId: base.churchBId,
      cycleId: foreignCycle.id,
      ministryMembershipId: foreign.membership.id,
    });
    const response = await app.inject({ method: 'GET', url: ROOT });
    expect(response.statusCode).toBe(200);
    expect(response.json().checks).toHaveLength(2);
    expect(response.json().checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: check.id, answerBy: '2026-09-05' }),
        expect.objectContaining({ id: secondCheck.id, answerBy: '2026-09-10' }),
      ]),
    );
    const hidden = await app.inject({
      method: 'GET',
      url: `${ROOT}/${foreignCheck.id}`,
    });
    expect(hidden.statusCode).toBe(404);
  });

  it('retains 401 signed out, 403 without active serving membership and private 404 for another Volunteer', async () => {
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
    const privateCheck = await app.inject({
      method: 'GET',
      url: `${ROOT}/${check.id}`,
    });
    expect(privateCheck.statusCode).toBe(404);
    expect(privateCheck.json().error).toBe('NOT_FOUND');
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date() })
      .where(eq(ministryMembership.id, other.membership.id));
    for (const url of [ROOT, `${ROOT}/${check.id}`]) {
      const inactive = await app.inject({ method: 'GET', url });
      expect(inactive.statusCode).toBe(403);
    }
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
    for (const url of [ROOT, `${ROOT}/${check.id}`]) {
      const forbidden = await app.inject({ method: 'GET', url });
      expect(forbidden.statusCode).toBe(403);
    }
    getSession.mockResolvedValue(null as never);
    for (const url of [ROOT, `${ROOT}/${check.id}`]) {
      const signedOut = await app.inject({ method: 'GET', url });
      expect(signedOut.statusCode).toBe(401);
    }
  });
});
