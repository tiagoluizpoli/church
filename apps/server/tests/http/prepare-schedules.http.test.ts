import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  assignment,
  cycle,
  ministry,
  outboxMessage,
  swapRequest,
} from '@church/db';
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
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import type { ParticipationState } from '@/modules/scheduling/domain/entities/ministry-participation';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  type SeededCycleLifecycle,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));

const { auth: mockAuth } = await import('@/main/di/server-auth');
const mockGetSession = vi.mocked(mockAuth.api.getSession);
const mockSetActiveOrganization = vi.mocked(mockAuth.api.setActiveOrganization);

const db = schedulingTestDb;

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Real managers, repositories, resolver and AuthorityService: only the
  // Better Auth session is a seam.
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const controller = new PrepareControllers({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    ...createSchedulingManagers().participationModules,
    availabilityCheckManager: {} as never,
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
        scopeRepository: {} as never,
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [],
        }),
      }),
    }),
    schedulingAuthority: {} as never,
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
  mockSetActiveOrganization.mockResolvedValue(null as never);
  await resetSchedulingPhase3Db();
});

interface SignInInput {
  userId: string;
  churchId: string | null;
}

function signIn({ userId, churchId }: SignInInput) {
  mockGetSession.mockResolvedValue({
    user: { id: userId },
    session: { activeOrganizationId: churchId },
  } as never);
}

function listSchedules(query: Record<string, string> = {}) {
  return app.inject({ method: 'GET', url: '/api/v1/prepare/schedules', query });
}

interface SeedPersonInput {
  churchId: string;
  accessLevel: 'admin' | 'member';
}

/** A Church Member with no Volunteer profile. */
async function seedMember({ churchId, accessLevel }: SeedPersonInput) {
  const userId = randomUUID();
  await buildUser({
    db,
    id: userId,
    name: `Person ${userId}`,
    email: `${userId}@test.com`,
  });
  await buildChurchMembership({ db, churchId, userId, accessLevel });
  return userId;
}

interface SeedServingMemberInput {
  churchId: string;
  ministryIds: string[];
  ministryAccessLevel: 'leader' | 'volunteer';
}

async function seedServingMember({
  churchId,
  ministryIds,
  ministryAccessLevel,
}: SeedServingMemberInput) {
  const userId = await seedMember({ churchId, accessLevel: 'member' });
  const volunteer = await buildVolunteer({ db, churchId, userId });
  for (const ministryId of ministryIds) {
    await buildMinistryMembership({
      db,
      churchId,
      ministryId,
      volunteerId: volunteer.id,
      ministryAccessLevel,
      roleIds: [],
      teams: [],
    });
  }
  return userId;
}

interface SeedCycleInput {
  churchId: string;
  name: string;
  month: string;
  lastDay: string;
  state: SeededCycleLifecycle;
}

function seedCycle({ churchId, name, month, lastDay, state }: SeedCycleInput) {
  return createSchedulingPhase3Cycle({
    churchId,
    name,
    startDate: new Date(`${month}-01T00:00:00.000Z`),
    endDate: new Date(`${month}-${lastDay}T00:00:00.000Z`),
    state,
  });
}

interface SeedParticipationInput {
  churchId: string;
  cycleId: string;
  ministryId: string;
  state: ParticipationState;
  serves?: boolean;
  eventStatus?: 'scheduled' | 'cancelled';
  startsAt?: string;
  endsAt?: string;
}

async function seedParticipation({
  churchId,
  cycleId,
  ministryId,
  state,
  serves = true,
  eventStatus = 'scheduled',
  startsAt = '2026-09-06T12:00:00.000Z',
  endsAt = '2026-09-06T14:00:00.000Z',
}: SeedParticipationInput) {
  const start = parseInstant({ value: startsAt });
  const end = parseInstant({ value: endsAt });
  const planningEvent = await buildEvent({
    db,
    churchId,
    cycleId,
    title: 'Sunday service',
    start,
    end,
    status: eventStatus,
  });
  const block = await buildEventTimeBlock({
    db,
    churchId,
    eventId: planningEvent.id,
    start,
    end,
  });
  const participation = await buildMinistryParticipation({
    db,
    churchId,
    ministryId,
    eventId: planningEvent.id,
    state,
    eventTimeBlockIds: serves ? [block.id] : [],
  });
  return { participation, block };
}

describe('late availability counts', () => {
  it('counts marks made after assignments for their Schedule', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      name: 'September',
      month: '2026-09',
      lastDay: '30',
      state: 'open',
    });
    const { participation, block } = await seedParticipation({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      state: 'assigning',
    });
    const role = await seedRole({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Greeter',
    });
    const shift = await seedShift({
      churchId: seed.churchAId,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      startTime: new Date('2026-09-06T12:00:00Z'),
      endTime: new Date('2026-09-06T14:00:00Z'),
      label: 'Morning',
    });
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const person = await seedVolunteerMembership({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Late',
      email: 'late-count@test.com',
    });
    await buildAssignment({
      db,
      churchId: seed.churchAId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      volunteerId: person.volunteer.id,
      status: 'pending',
      assignedAt: parseInstant({ value: '2020-01-01T00:00:00Z' }),
    });
    const check = await buildAvailabilityCheck({
      db,
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryMembershipId: person.membership.id,
      state: 'confirmed',
    });
    await buildUnavailableShift({
      db,
      churchId: seed.churchAId,
      availabilityCheckId: check.id,
      shiftId: shift.id,
    });
    signIn({ userId: seed.adminUserId, churchId: seed.churchAId });
    const assignmentsBefore = await db.select().from(assignment);
    const outboxBefore = await db.select().from(outboxMessage);
    const response = await listSchedules();
    expect(response.statusCode).toBe(200);
    expect(response.json().schedules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ministry: expect.objectContaining({ id: seed.ministryAId }),
          cycle: expect.objectContaining({ id: cycle.id }),
          lateMarkCount: 1,
        }),
      ]),
    );
    expect(await db.select().from(assignment)).toEqual(assignmentsBefore);
    expect(await db.select().from(outboxMessage)).toEqual(outboxBefore);
  });
});

describe('GET /prepare/schedules gapCount', () => {
  const FUTURE = '2099-09-06T12:00:00Z';
  const FUTURE_END = '2099-09-06T14:00:00Z';

  async function seedGapSchedule({
    eventStatus,
    shiftStart = FUTURE,
    shiftEnd = FUTURE_END,
    requirements,
  }: {
    eventStatus?: 'scheduled' | 'cancelled';
    shiftStart?: string;
    shiftEnd?: string;
    requirements: { peopleNeeded: number; assigned: number }[];
  }) {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      name: 'September',
      month: '2026-09',
      lastDay: '30',
      state: 'open',
    });
    const { participation, block } = await seedParticipation({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      state: 'assigning',
      eventStatus,
      startsAt: shiftStart,
      endsAt: shiftEnd,
    });
    const shift = await seedShift({
      churchId: seed.churchAId,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      startTime: new Date(shiftStart),
      endTime: new Date(shiftEnd),
      label: 'Morning',
    });
    for (const [index, { peopleNeeded, assigned }] of requirements.entries()) {
      const role = await seedRole({
        churchId: seed.churchAId,
        ministryId: seed.ministryAId,
        name: `Role ${index}`,
      });
      const requirement = await seedRequirement({
        churchId: seed.churchAId,
        participationId: participation.id,
        shiftId: shift.id,
        roleId: role.id,
        peopleNeeded,
      });
      for (let n = 0; n < assigned; n += 1) {
        const person = await seedVolunteerMembership({
          churchId: seed.churchAId,
          ministryId: seed.ministryAId,
          name: `Person ${index}-${n}`,
          email: `gap-${index}-${n}@test.com`,
        });
        await buildAssignment({
          db,
          churchId: seed.churchAId,
          participationId: participation.id,
          shiftId: shift.id,
          roleId: role.id,
          shiftRequirementId: requirement.id,
          volunteerId: person.volunteer.id,
          status: 'pending',
        });
      }
    }
    signIn({ userId: seed.adminUserId, churchId: seed.churchAId });
    const response = await listSchedules();
    const row = response
      .json()
      .schedules.find(
        (item: { ministry: { id: string }; cycle: { id: string } }) =>
          item.ministry.id === seed.ministryAId && item.cycle.id === cycle.id,
      );
    return { seed, row };
  }

  it('sums the unfilled headcount across requirements, counting partial staffing and never going negative', async () => {
    const { row } = await seedGapSchedule({
      requirements: [
        { peopleNeeded: 3, assigned: 1 },
        { peopleNeeded: 2, assigned: 2 },
        { peopleNeeded: 1, assigned: 0 },
      ],
    });
    expect(row.gapCount).toBe(3);
  });

  it('leaves out a cancelled Event and a started Shift', async () => {
    const cancelled = await seedGapSchedule({
      eventStatus: 'cancelled',
      requirements: [{ peopleNeeded: 2, assigned: 0 }],
    });
    expect(cancelled.row?.gapCount ?? 0).toBe(0);
    await resetSchedulingPhase3Db();
    const started = await seedGapSchedule({
      shiftStart: '2020-09-06T12:00:00Z',
      shiftEnd: '2020-09-06T14:00:00Z',
      requirements: [{ peopleNeeded: 2, assigned: 0 }],
    });
    expect(started.row.gapCount).toBe(0);
  });

  it('counts who a publish would send, and keeps a cancelled Schedule with people openable', async () => {
    const live = await seedGapSchedule({
      requirements: [{ peopleNeeded: 2, assigned: 1 }],
    });
    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/prepare/schedules/${live.seed.ministryAId}/${live.row.cycle.id}`,
    });
    expect(read.json()).toMatchObject({ assignedCount: 1, canAssemble: true });

    await resetSchedulingPhase3Db();
    const cancelled = await seedGapSchedule({
      eventStatus: 'cancelled',
      requirements: [{ peopleNeeded: 2, assigned: 1 }],
    });
    expect(cancelled.row).toMatchObject({
      stage: 'not_serving',
      canAssemble: true,
    });
    const after = await app.inject({
      method: 'GET',
      url: `/api/v1/prepare/schedules/${cancelled.seed.ministryAId}/${cancelled.row.cycle.id}`,
    });
    expect(after.json()).toMatchObject({ assignedCount: 0 });
  });

  it('does not carry gaps of another Church into this one', async () => {
    const { seed } = await seedGapSchedule({
      requirements: [{ peopleNeeded: 2, assigned: 0 }],
    });
    const adminB = await seedMember({
      churchId: seed.churchBId,
      accessLevel: 'admin',
    });
    signIn({ userId: adminB, churchId: seed.churchBId });
    const schedules = (await listSchedules()).json().schedules;
    expect(JSON.stringify(schedules)).not.toContain(seed.ministryAId);
  });
});

describe('GET /prepare/schedules access', () => {
  it('answers 401 when signed out', async () => {
    mockGetSession.mockResolvedValue(null as never);

    const response = await listSchedules();

    expect(response.statusCode).toBe(401);
  });

  it('answers 403 for a Volunteer who leads nothing and for a plain member', async () => {
    const { churchAId, ministryAId } = await seedSchedulingPhase3Base();

    signIn({
      userId: await seedServingMember({
        churchId: churchAId,
        ministryIds: [ministryAId],
        ministryAccessLevel: 'volunteer',
      }),
      churchId: churchAId,
    });
    expect((await listSchedules()).statusCode).toBe(403);

    signIn({
      userId: await seedMember({ churchId: churchAId, accessLevel: 'member' }),
      churchId: churchAId,
    });
    expect((await listSchedules()).statusCode).toBe(403);
  });

  it('answers 403 for the leader of an archived Ministry only', async () => {
    const { churchAId } = await seedSchedulingPhase3Base();
    const archived = await buildMinistry({
      db,
      churchId: churchAId,
      name: 'Archived',
    });
    const userId = await seedServingMember({
      churchId: churchAId,
      ministryIds: [archived.id],
      ministryAccessLevel: 'leader',
    });
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, archived.id));
    signIn({ userId, churchId: churchAId });

    expect((await listSchedules()).statusCode).toBe(403);
  });
});

describe('GET /prepare/schedules scoping', () => {
  /** Church A: Alpha, Beta, Gamma and one archived Ministry; one Draft, one Open and one Past Cycle. */
  async function seedChurch() {
    const base = await seedSchedulingPhase3Base();
    const { churchAId: churchId } = base;
    const alpha = await buildMinistry({ db, churchId, name: 'Alpha' });
    const beta = await buildMinistry({ db, churchId, name: 'Beta' });
    await buildMinistry({ db, churchId, name: 'Gamma' });
    const archived = await buildMinistry({ db, churchId, name: 'Archived' });
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, archived.id));
    await seedCycle({
      churchId,
      name: 'November 2026',
      month: '2026-11',
      lastDay: '30',
      state: 'draft',
    });
    const opened = await seedCycle({
      churchId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const past = await seedCycle({
      churchId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    return {
      ...base,
      churchId,
      alpha,
      beta,
      opened,
      past,
    };
  }

  it('gives a ChurchAdmin without a Volunteer profile every active Ministry × Open/Past Cycle, newest Cycle first', async () => {
    const seed = await seedChurch();
    signIn({
      userId: await seedMember({
        churchId: seed.churchId,
        accessLevel: 'admin',
      }),
      churchId: seed.churchId,
    });

    const response = await listSchedules({ period: 'all' });

    expect(response.statusCode).toBe(200);
    const { schedules } = response.json();
    expect(
      schedules.map(
        (row: { ministry: { name: string }; cycle: { name: string } }) =>
          `${row.cycle.name} · ${row.ministry.name}`,
      ),
    ).toEqual([
      'October 2026 · Alpha',
      'October 2026 · Beta',
      'October 2026 · Gamma',
      'October 2026 · Scheduling Ministry A',
      'September 2026 · Alpha',
      'September 2026 · Beta',
      'September 2026 · Gamma',
      'September 2026 · Scheduling Ministry A',
    ]);
    expect(schedules[0]).toEqual({
      ministry: { id: seed.alpha.id, name: 'Alpha' },
      cycle: {
        id: seed.opened.id,
        name: 'October 2026',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        state: 'open',
      },
      stage: 'not_serving',
      lateMarkCount: 0,
      openSwapRequestCount: 0,
      gapCount: 0,
      affectedVolunteerCount: 0,
      canAssemble: false,
    });
    expect(schedules[4].cycle).toEqual({
      id: seed.past.id,
      name: 'September 2026',
      startDate: '2026-09-01',
      endDate: '2026-09-30',
      state: 'past',
    });
  });

  it('gives a leader only the Ministries they lead, one or two', async () => {
    const seed = await seedChurch();
    const namesFor = async (ministryIds: string[]) => {
      signIn({
        userId: await seedServingMember({
          churchId: seed.churchId,
          ministryIds,
          ministryAccessLevel: 'leader',
        }),
        churchId: seed.churchId,
      });
      const response = await listSchedules();
      expect(response.statusCode).toBe(200);
      return response
        .json()
        .schedules.filter(
          (row: { cycle: { id: string } }) => row.cycle.id === seed.opened.id,
        )
        .map((row: { ministry: { name: string } }) => row.ministry.name);
    };

    expect(await namesFor([seed.alpha.id])).toEqual(['Alpha']);
    expect(await namesFor([seed.alpha.id, seed.beta.id])).toEqual([
      'Alpha',
      'Beta',
    ]);
  });

  it('never carries another Church across the Active Church boundary', async () => {
    const seed = await seedChurch();
    const foreignCycle = await seedCycle({
      churchId: seed.churchBId,
      name: 'Foreign cycle',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    await seedParticipation({
      churchId: seed.churchBId,
      cycleId: foreignCycle.id,
      ministryId: seed.ministryBId,
      state: 'published',
    });
    await buildChurchMembership({
      db,
      churchId: seed.churchBId,
      userId: seed.adminUserId,
      accessLevel: 'admin',
    });

    signIn({ userId: seed.adminUserId, churchId: seed.churchAId });
    const inChurchA = (await listSchedules()).json().schedules;
    expect(JSON.stringify(inChurchA)).not.toContain(foreignCycle.id);
    expect(JSON.stringify(inChurchA)).not.toContain(seed.ministryBId);

    signIn({ userId: seed.adminUserId, churchId: seed.churchBId });
    expect((await listSchedules()).json().schedules).toEqual([
      {
        ministry: { id: seed.ministryBId, name: 'Scheduling Ministry B' },
        cycle: {
          id: foreignCycle.id,
          name: 'Foreign cycle',
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          state: 'open',
        },
        stage: 'published',
        lateMarkCount: 0,
        openSwapRequestCount: 0,
        gapCount: 0,
        affectedVolunteerCount: 0,
        canAssemble: true,
      },
    ]);
  });

  it('refuses a session whose Active Church the caller does not belong to', async () => {
    const seed = await seedChurch();
    const userId = await seedMember({
      churchId: seed.churchBId,
      accessLevel: 'member',
    });
    signIn({ userId, churchId: seed.churchAId });

    const response = await listSchedules();

    expect(response.statusCode).toBe(403);
  });

  it('answers 404 when a row target names a foreign Church, Ministry or Cycle', async () => {
    const seed = await seedChurch();
    const foreignCycle = await seedCycle({
      churchId: seed.churchBId,
      name: 'Foreign cycle',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const leader = await seedServingMember({
      churchId: seed.churchId,
      ministryIds: [seed.alpha.id],
      ministryAccessLevel: 'leader',
    });
    signIn({ userId: leader, churchId: seed.churchId });
    const openSchedule = (cycleId: string, ministryId: string) =>
      app.inject({
        method: 'GET',
        url: `/api/v1/prepare/cycles/${cycleId}/participation?ministryId=${ministryId}`,
      });

    const own = await openSchedule(seed.opened.id, seed.alpha.id);
    const otherMinistry = await openSchedule(seed.opened.id, seed.beta.id);
    const foreignChurchMinistry = await openSchedule(
      seed.opened.id,
      seed.ministryBId,
    );
    const foreignChurchCycle = await openSchedule(
      foreignCycle.id,
      seed.alpha.id,
    );

    expect(own.statusCode).toBe(200);
    expect(otherMinistry.statusCode).toBe(404);
    expect(foreignChurchMinistry.statusCode).toBe(404);
    expect(foreignChurchCycle.statusCode).toBe(404);
  });
});

describe('GET /prepare/schedules stage', () => {
  async function seedOneSchedule() {
    const { churchAId: churchId, ministryAId: ministryId } =
      await seedSchedulingPhase3Base();
    const cycle = await seedCycle({
      churchId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const userId = await seedMember({ churchId, accessLevel: 'admin' });
    signIn({ userId, churchId });
    return { churchId, ministryId, cycleId: cycle.id };
  }

  async function readRow() {
    const response = await listSchedules();
    expect(response.statusCode).toBe(200);
    const [row] = response.json().schedules;
    return row;
  }

  it.each([
    ['preparing', 'to_prepare'],
    ['assigning', 'assigning'],
    ['published', 'published'],
  ] as const)('reads %s as %s', async (state, stage) => {
    const seed = await seedOneSchedule();
    await seedParticipation({ ...seed, state });

    const row = await readRow();

    expect(row.stage).toBe(stage);
    expect(row).not.toHaveProperty('asking');
  });

  it('counts confirmed of asked while asking, leaving out withdrawn checks, ended memberships, other Ministries and other Cycles', async () => {
    const seed = await seedOneSchedule();
    const { churchId, ministryId, cycleId } = seed;
    await seedParticipation({ ...seed, state: 'availability_requested' });
    const otherCycle = await seedCycle({
      churchId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    const otherMinistry = await buildMinistry({
      db,
      churchId,
      name: 'Other',
    });

    const seedMembership = async (
      targetMinistryId: string,
      status: 'active' | 'inactive' = 'active',
    ) => {
      const userId = await seedMember({ churchId, accessLevel: 'member' });
      const volunteer = await buildVolunteer({ db, churchId, userId });
      return buildMinistryMembership({
        db,
        churchId,
        ministryId: targetMinistryId,
        volunteerId: volunteer.id,
        ministryAccessLevel: 'volunteer',
        status,
        roleIds: [],
        teams: [],
      });
    };
    const confirmed = await seedMembership(ministryId);
    const pending = await seedMembership(ministryId);
    const otherPending = await seedMembership(ministryId);
    const withdrawn = await seedMembership(ministryId);
    const ended = await seedMembership(ministryId, 'inactive');
    const elsewhere = await seedMembership(otherMinistry.id);

    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: confirmed.id,
      state: 'confirmed',
    });
    for (const { id: ministryMembershipId } of [pending, otherPending]) {
      await buildAvailabilityCheck({
        db,
        churchId,
        cycleId,
        ministryMembershipId,
        state: 'pending',
      });
    }
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: withdrawn.id,
      state: 'confirmed',
      withdrawnAt: parseInstant({ value: '2026-09-20T12:00:00.000Z' }),
    });
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: ended.id,
      state: 'confirmed',
    });
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId: elsewhere.id,
      state: 'confirmed',
    });
    await buildAvailabilityCheck({
      db,
      churchId,
      cycleId: otherCycle.id,
      ministryMembershipId: confirmed.id,
      state: 'confirmed',
    });

    const { schedules } = (await listSchedules()).json();
    const row = schedules.find(
      (candidate: { cycle: { id: string }; ministry: { id: string } }) =>
        candidate.cycle.id === cycleId && candidate.ministry.id === ministryId,
    );

    expect(row.stage).toBe('asking');
    expect(row.asking).toEqual({ confirmed: 1, asked: 3 });
  });

  it('reports zero counts while asking a Ministry nobody could be asked in', async () => {
    const seed = await seedOneSchedule();
    await seedParticipation({ ...seed, state: 'availability_requested' });

    const row = await readRow();

    expect(row.stage).toBe('asking');
    expect(row.asking).toEqual({ confirmed: 0, asked: 0 });
  });

  it('reads a Ministry with no inclusions as not serving, with or without participations', async () => {
    const seed = await seedOneSchedule();
    expect((await readRow()).stage).toBe('not_serving');

    await seedParticipation({ ...seed, state: 'preparing', serves: false });

    expect((await readRow()).stage).toBe('not_serving');
  });

  it.each([
    [['published', 'preparing'], 'to_prepare'],
    [['published', 'availability_requested', 'assigning'], 'asking'],
    [['published', 'assigning'], 'assigning'],
    [['published', 'published'], 'published'],
  ] as const)('takes the furthest-behind stage of legacy mix %j', async (states, stage) => {
    const seed = await seedOneSchedule();
    for (const state of states) {
      await seedParticipation({ ...seed, state });
    }

    expect((await readRow()).stage).toBe(stage);
  });

  it('ignores an opted-out Event and a cancelled Event when finding the furthest-behind stage', async () => {
    const seed = await seedOneSchedule();
    await seedParticipation({ ...seed, state: 'published' });
    await seedParticipation({ ...seed, state: 'preparing', serves: false });
    await seedParticipation({
      ...seed,
      state: 'preparing',
      eventStatus: 'cancelled',
    });

    expect((await readRow()).stage).toBe('published');
  });

  it('keeps deriving the stage of a Past Cycle', async () => {
    const seed = await seedOneSchedule();
    const pastCycle = await seedCycle({
      churchId: seed.churchId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    await seedParticipation({
      ...seed,
      cycleId: pastCycle.id,
      state: 'published',
    });

    const { schedules } = (await listSchedules({ period: 'past' })).json();
    const past = schedules.find(
      (row: { cycle: { id: string } }) => row.cycle.id === pastCycle.id,
    );

    expect(past.cycle.state).toBe('past');
    expect(past.stage).toBe('published');
  });
});

describe('GET /prepare/schedules filters, counts and pages', () => {
  /** Open October: Beta to prepare, Alpha published, Ministry A not serving. Past September: Alpha to prepare. */
  async function seedList() {
    const base = await seedSchedulingPhase3Base();
    const { churchAId: churchId } = base;
    const alpha = await buildMinistry({ db, churchId, name: 'Alpha' });
    const beta = await buildMinistry({ db, churchId, name: 'Beta' });
    const october = await seedCycle({
      churchId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const september = await seedCycle({
      churchId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    await seedParticipation({
      churchId,
      cycleId: october.id,
      ministryId: alpha.id,
      state: 'published',
    });
    await seedParticipation({
      churchId,
      cycleId: october.id,
      ministryId: beta.id,
      state: 'preparing',
    });
    await seedParticipation({
      churchId,
      cycleId: september.id,
      ministryId: alpha.id,
      state: 'preparing',
    });
    return { ...base, churchId, alpha, beta, october, september };
  }

  // Stage names are the wire keys.
  const COUNTS = Object.fromEntries([
    ['to_prepare', 1],
    ['asking', 0],
    ['assigning', 0],
    ['published', 1],
    ['not_serving', 1],
  ]);

  async function signInAdmin(churchId: string) {
    signIn({
      userId: await seedMember({ churchId, accessLevel: 'admin' }),
      churchId,
    });
  }

  async function labels(query: Record<string, string> = {}) {
    const response = await listSchedules(query);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.counts).toEqual(COUNTS);
    return body.schedules.map(
      (row: { ministry: { name: string }; cycle: { name: string } }) =>
        `${row.cycle.name} · ${row.ministry.name}`,
    );
  }

  it('lists current Schedules by stage, with stage counts and the Ministry options', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);

    const body = (await listSchedules()).json();

    expect(
      body.schedules.map(
        (row: { ministry: { name: string }; stage: string }) =>
          `${row.ministry.name} · ${row.stage}`,
      ),
    ).toEqual([
      'Beta · to_prepare',
      'Alpha · published',
      'Scheduling Ministry A · not_serving',
    ]);
    expect(body.counts).toEqual(COUNTS);
    expect(body.options.ministries).toEqual([
      { id: seed.alpha.id, name: 'Alpha' },
      { id: seed.beta.id, name: 'Beta' },
      { id: seed.ministryAId, name: 'Scheduling Ministry A' },
    ]);
    expect(body).not.toHaveProperty('nextCursor');
  });

  it('puts Past Schedules after every current one, ignoring their stage', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);

    expect(await labels({ period: 'past' })).toEqual([
      'September 2026 · Alpha',
      'September 2026 · Beta',
      'September 2026 · Scheduling Ministry A',
    ]);
    expect(await labels({ period: 'all' })).toEqual([
      'October 2026 · Beta',
      'October 2026 · Alpha',
      'October 2026 · Scheduling Ministry A',
      'September 2026 · Alpha',
      'September 2026 · Beta',
      'September 2026 · Scheduling Ministry A',
    ]);
  });

  it('filters by stage, Ministry and a case-insensitive Ministry or Cycle name, keeping the counts', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);

    expect(await labels({ stage: 'published' })).toEqual([
      'October 2026 · Alpha',
    ]);
    expect(await labels({ period: 'all', stage: 'to_prepare' })).toEqual([
      'October 2026 · Beta',
      'September 2026 · Alpha',
    ]);
    expect(await labels({ period: 'all', ministryId: seed.beta.id })).toEqual([
      'October 2026 · Beta',
      'September 2026 · Beta',
    ]);
    expect(await labels({ search: ' ALP ' })).toEqual(['October 2026 · Alpha']);
    expect(await labels({ period: 'all', search: 'septem' })).toEqual([
      'September 2026 · Alpha',
      'September 2026 · Beta',
      'September 2026 · Scheduling Ministry A',
    ]);
    expect(await labels({ search: '%' })).toEqual([]);
  });

  it('ignores accents in a Ministry or Cycle name search', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);
    await db
      .update(ministry)
      .set({ name: 'Sílvia' })
      .where(eq(ministry.id, seed.alpha.id));
    await db
      .update(cycle)
      .set({ name: 'Conceição 2026' })
      .where(eq(cycle.id, seed.september.id));

    for (const search of ['silvia', 'Sílvia']) {
      expect(await labels({ search })).toEqual(['October 2026 · Sílvia']);
    }
    expect(await labels({ period: 'all', search: 'conceicao' })).toContain(
      'Conceição 2026 · Sílvia',
    );
  });

  it('matches %, _ and \\ in a search literally', async () => {
    const seed = await seedList();
    for (const name of ['50% off', 'a_b', 'back\\slash']) {
      await buildMinistry({ db, churchId: seed.churchId, name });
    }
    await signInAdmin(seed.churchId);

    for (const [search, expected] of [
      ['%', 'October 2026 · 50% off'],
      ['_', 'October 2026 · a_b'],
      ['\\', 'October 2026 · back\\slash'],
    ] as const) {
      const body = (await listSchedules({ search })).json();
      expect(
        body.schedules.map(
          (row: { ministry: { name: string }; cycle: { name: string } }) =>
            `${row.cycle.name} · ${row.ministry.name}`,
        ),
        search,
      ).toEqual([expected]);
    }
  });

  it('pages through the whole order with an opaque cursor and the same counts on every page', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);
    const everything = await labels({ period: 'all' });

    const paged: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const response = await listSchedules({
        period: 'all',
        limit: '4',
        ...(cursor ? { cursor } : {}),
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.counts).toEqual(COUNTS);
      paged.push(
        ...body.schedules.map(
          (row: { ministry: { name: string }; cycle: { name: string } }) =>
            `${row.cycle.name} · ${row.ministry.name}`,
        ),
      );
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(2);
    expect(paged).toEqual(everything);
  });

  it('scopes counts and options to the Ministries a leader leads', async () => {
    const seed = await seedList();
    signIn({
      userId: await seedServingMember({
        churchId: seed.churchId,
        ministryIds: [seed.beta.id],
        ministryAccessLevel: 'leader',
      }),
      churchId: seed.churchId,
    });

    const body = (await listSchedules()).json();

    expect(body.counts).toEqual({
      ...COUNTS,
      ...Object.fromEntries([
        ['published', 0],
        ['not_serving', 0],
      ]),
    });
    expect(body.options.ministries).toEqual([
      { id: seed.beta.id, name: 'Beta' },
    ]);
  });

  /** A published Ministry in the Open Cycle whose future Assignment has an open Swap request. */
  async function seedPublishedWithSwapRequest(
    seed: Awaited<ReturnType<typeof seedList>>,
  ) {
    const { churchId } = seed;
    const gamma = await buildMinistry({ db, churchId, name: 'Gamma' });
    const startsAt = '2099-10-04T12:00:00.000Z';
    const endsAt = '2099-10-04T14:00:00.000Z';
    const { participation, block } = await seedParticipation({
      churchId,
      cycleId: seed.october.id,
      ministryId: gamma.id,
      state: 'published',
      startsAt,
      endsAt,
    });
    const shift = await seedShift({
      churchId,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      startTime: new Date(startsAt),
      endTime: new Date(endsAt),
      label: 'Morning',
    });
    const role = await seedRole({
      churchId,
      ministryId: gamma.id,
      name: 'Usher',
    });
    const requirement = await seedRequirement({
      churchId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const person = await seedVolunteerMembership({
      churchId,
      ministryId: gamma.id,
      name: 'Swapper',
      email: 'swapper@test.com',
    });
    const assigned = await buildAssignment({
      db,
      churchId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      volunteerId: person.volunteer.id,
      status: 'pending',
    });
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: assigned.id,
      status: 'open',
      raisedBy: person.volunteer.userId,
    });
  }

  it('keeps only current Schedules that wait on the leader when asked for attention, paging them', async () => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);

    // Published without a Swap request, not serving and Past rows all drop out.
    expect(await labels({ period: 'all', attention: 'true' })).toEqual([
      'October 2026 · Beta',
    ]);
    expect(await labels({ attention: 'false' })).toHaveLength(3);

    await seedPublishedWithSwapRequest(seed);
    const first = (
      await listSchedules({ attention: 'true', limit: '1' })
    ).json();
    expect(
      first.schedules.map(
        ({ ministry }: { ministry: { name: string } }) => ministry.name,
      ),
    ).toEqual(['Beta']);
    expect(first.nextCursor).toEqual(expect.any(String));
    const rest = (
      await listSchedules({
        attention: 'true',
        limit: '1',
        cursor: first.nextCursor,
      })
    ).json();
    expect(rest.schedules).toMatchObject([
      {
        ministry: { name: 'Gamma' },
        stage: 'published',
        openSwapRequestCount: 1,
      },
    ]);
    expect(rest).not.toHaveProperty('nextCursor');
  });

  function getSchedule(ministryId: string, cycleId: string) {
    return app.inject({
      method: 'GET',
      url: `/api/v1/prepare/schedules/${ministryId}/${cycleId}`,
    });
  }

  it("answers 404 outside a leader's Ministries, for a Draft Cycle and for an unknown pair", async () => {
    const seed = await seedList();
    const draft = await seedCycle({
      churchId: seed.churchId,
      name: 'November 2026',
      month: '2026-11',
      lastDay: '30',
      state: 'draft',
    });
    signIn({
      userId: await seedServingMember({
        churchId: seed.churchId,
        ministryIds: [seed.beta.id],
        ministryAccessLevel: 'leader',
      }),
      churchId: seed.churchId,
    });

    expect((await getSchedule(seed.beta.id, seed.october.id)).statusCode).toBe(
      200,
    );
    expect((await getSchedule(seed.alpha.id, seed.october.id)).statusCode).toBe(
      404,
    );
    expect((await getSchedule(seed.beta.id, draft.id)).statusCode).toBe(404);
    expect((await getSchedule(randomUUID(), seed.october.id)).statusCode).toBe(
      404,
    );
    expect((await getSchedule(seed.beta.id, randomUUID())).statusCode).toBe(
      404,
    );
  });

  it.each([
    ['an unknown period', { period: 'later' }],
    ['an unknown stage', { stage: 'done' }],
    ['a malformed Ministry id', { ministryId: 'nope' }],
    ['a blank search', { search: '   ' }],
    ['a cursor it never issued', { cursor: 'garbage' }],
    ['a page larger than the maximum', { limit: '51' }],
  ])('answers 422 for %s', async (_label, query) => {
    const seed = await seedList();
    await signInAdmin(seed.churchId);

    expect((await listSchedules(query)).statusCode).toBe(422);
  });
});

describe('GET /prepare/schedules order, attention and scope', () => {
  interface SeedOpenSwapRequestInput {
    churchId: string;
    cycleId: string;
    ministryId: string;
    state: ParticipationState;
    serves?: boolean;
    volunteerName: string;
  }

  /** A participation whose future Assignment has an open Swap request. */
  async function seedOpenSwapRequest({
    churchId,
    cycleId,
    ministryId,
    state,
    serves,
    volunteerName,
  }: SeedOpenSwapRequestInput) {
    const startsAt = '2099-10-04T12:00:00.000Z';
    const endsAt = '2099-10-04T14:00:00.000Z';
    const { participation, block } = await seedParticipation({
      churchId,
      cycleId,
      ministryId,
      state,
      serves,
      startsAt,
      endsAt,
    });
    const shift = await seedShift({
      churchId,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      startTime: new Date(startsAt),
      endTime: new Date(endsAt),
      label: 'Morning',
    });
    const role = await seedRole({
      churchId,
      ministryId,
      name: `Usher ${volunteerName}`,
    });
    const requirement = await seedRequirement({
      churchId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const person = await seedVolunteerMembership({
      churchId,
      ministryId,
      name: volunteerName,
      email: `${volunteerName.toLowerCase()}@test.com`,
    });
    const assigned = await buildAssignment({
      db,
      churchId,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      volunteerId: person.volunteer.id,
      status: 'pending',
    });
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: assigned.id,
      status: 'open',
      raisedBy: person.volunteer.userId,
    });
  }

  /**
   * Open October 2026 (10-01..10-31): Alpha and Beta to prepare, Gamma asking
   * with an open Swap request, Delta assigning, Scheduling Ministry A not serving.
   * Open November 2026: Alpha published, Beta published with an
   * open Swap request, Gamma not serving with an open Swap request on an
   * opted-out block, Delta and Scheduling Ministry A not serving.
   * Past September 2026: Alpha to prepare, Beta published with an open Swap request.
   */
  async function seedBoard() {
    const base = await seedSchedulingPhase3Base();
    const { churchAId: churchId } = base;
    const alpha = await buildMinistry({ db, churchId, name: 'Alpha' });
    const beta = await buildMinistry({ db, churchId, name: 'Beta' });
    const gamma = await buildMinistry({ db, churchId, name: 'Gamma' });
    const delta = await buildMinistry({ db, churchId, name: 'Delta' });
    const october = await seedCycle({
      churchId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const november = await seedCycle({
      churchId,
      name: 'November 2026',
      month: '2026-11',
      lastDay: '30',
      state: 'open',
    });
    const september = await seedCycle({
      churchId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    for (const [ministryId, state] of [
      [alpha.id, 'preparing'],
      [beta.id, 'preparing'],
      [delta.id, 'assigning'],
    ] as const) {
      await seedParticipation({
        churchId,
        cycleId: october.id,
        ministryId,
        state,
      });
    }
    await seedOpenSwapRequest({
      churchId,
      cycleId: october.id,
      ministryId: gamma.id,
      state: 'availability_requested',
      volunteerName: 'Gina',
    });
    await seedParticipation({
      churchId,
      cycleId: november.id,
      ministryId: alpha.id,
      state: 'published',
    });
    await seedOpenSwapRequest({
      churchId,
      cycleId: november.id,
      ministryId: beta.id,
      state: 'published',
      volunteerName: 'Bruno',
    });
    await seedOpenSwapRequest({
      churchId,
      cycleId: november.id,
      ministryId: gamma.id,
      state: 'published',
      serves: false,
      volunteerName: 'Gabi',
    });
    await seedParticipation({
      churchId,
      cycleId: september.id,
      ministryId: alpha.id,
      state: 'preparing',
    });
    await seedOpenSwapRequest({
      churchId,
      cycleId: september.id,
      ministryId: beta.id,
      state: 'published',
      volunteerName: 'Paulo',
    });
    return {
      ...base,
      churchId,
      alpha,
      beta,
      gamma,
      delta,
      october,
      november,
      september,
    };
  }

  const FULL_ORDER = [
    'October 2026 · Alpha · to_prepare',
    'October 2026 · Beta · to_prepare',
    'October 2026 · Gamma · asking',
    'October 2026 · Delta · assigning',
    'November 2026 · Alpha · published',
    'November 2026 · Beta · published',
    'November 2026 · Delta · not_serving',
    'November 2026 · Gamma · not_serving',
    'November 2026 · Scheduling Ministry A · not_serving',
    'October 2026 · Scheduling Ministry A · not_serving',
    'September 2026 · Alpha · to_prepare',
    'September 2026 · Beta · published',
    'September 2026 · Delta · not_serving',
    'September 2026 · Gamma · not_serving',
    'September 2026 · Scheduling Ministry A · not_serving',
  ];

  const ATTENTION = [
    'October 2026 · Alpha · to_prepare',
    'October 2026 · Beta · to_prepare',
    'October 2026 · Gamma · asking',
    'October 2026 · Delta · assigning',
    'November 2026 · Beta · published',
  ];

  async function signInAdmin(churchId: string) {
    signIn({
      userId: await seedMember({ churchId, accessLevel: 'admin' }),
      churchId,
    });
  }

  async function rows(query: Record<string, string> = {}) {
    const response = await listSchedules(query);
    expect(response.statusCode).toBe(200);
    return response
      .json()
      .schedules.map(
        (row: {
          ministry: { name: string };
          cycle: { name: string };
          stage: string;
        }) => `${row.cycle.name} · ${row.ministry.name} · ${row.stage}`,
      );
  }

  async function everyPage(query: Record<string, string>) {
    const paged: string[] = [];
    let cursor: string | undefined;
    do {
      const response = await listSchedules({
        ...query,
        ...(cursor ? { cursor } : {}),
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      paged.push(
        ...body.schedules.map(
          (row: {
            ministry: { name: string };
            cycle: { name: string };
            stage: string;
          }) => `${row.cycle.name} · ${row.ministry.name} · ${row.stage}`,
        ),
      );
      cursor = body.nextCursor;
    } while (cursor);
    return paged;
  }

  function getSchedule(ministryId: string, cycleId: string) {
    return app.inject({
      method: 'GET',
      url: `/api/v1/prepare/schedules/${ministryId}/${cycleId}`,
    });
  }

  it('orders by stage, Cycle start and end newest first, then Ministry name, with Past last', async () => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    expect(await rows({ period: 'all' })).toEqual(FULL_ORDER);
    expect(await rows({ period: 'all', attention: 'false' })).toEqual(
      FULL_ORDER,
    );
  });

  it.each([
    '1',
    '2',
    '3',
  ])('pages with limit %s across every boundary without duplicates or gaps', async (limit) => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    expect(await everyPage({ period: 'all', limit })).toEqual(FULL_ORDER);
    expect(
      await everyPage({ period: 'all', attention: 'true', limit }),
    ).toEqual(ATTENTION);
  });

  it('keeps unfinished current Schedules and Published ones with an open Swap request when asked for attention', async () => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    expect(await rows({ attention: 'true' })).toEqual(ATTENTION);
    expect(await rows({ period: 'all', attention: 'true' })).toEqual(ATTENTION);
    expect(await rows({ period: 'past', attention: 'true' })).toEqual([]);
  });

  it('combines attention with the stage filter', async () => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    expect(await rows({ attention: 'true', stage: 'published' })).toEqual([
      'November 2026 · Beta · published',
    ]);
    expect(await rows({ attention: 'true', stage: 'to_prepare' })).toEqual([
      'October 2026 · Alpha · to_prepare',
      'October 2026 · Beta · to_prepare',
    ]);
    expect(await rows({ attention: 'true', stage: 'not_serving' })).toEqual([]);
  });

  it('counts current Schedules per stage on every page, whatever the filters', async () => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    const response = await listSchedules({
      period: 'past',
      stage: 'published',
      limit: '1',
    });

    expect(response.json().counts).toEqual(
      Object.fromEntries([
        ['to_prepare', 2],
        ['asking', 1],
        ['assigning', 1],
        ['published', 2],
        ['not_serving', 4],
      ]),
    );
  });

  it('keeps a leader to the Ministries they lead, even when naming another one', async () => {
    const seed = await seedBoard();
    signIn({
      userId: await seedServingMember({
        churchId: seed.churchId,
        ministryIds: [seed.beta.id],
        ministryAccessLevel: 'leader',
      }),
      churchId: seed.churchId,
    });

    expect(await rows({ period: 'all' })).toEqual([
      'October 2026 · Beta · to_prepare',
      'November 2026 · Beta · published',
      'September 2026 · Beta · published',
    ]);
    expect(await rows({ period: 'all', ministryId: seed.alpha.id })).toEqual(
      [],
    );
    expect((await getSchedule(seed.alpha.id, seed.october.id)).statusCode).toBe(
      404,
    );
  });

  it('reads one Schedule with its stage, counts, Cycle and Ministry', async () => {
    const seed = await seedBoard();
    await signInAdmin(seed.churchId);

    const published = await getSchedule(seed.beta.id, seed.november.id);
    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({
      ministry: { id: seed.beta.id, name: 'Beta' },
      cycle: {
        id: seed.november.id,
        name: 'November 2026',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        state: 'open',
      },
      stage: 'published',
      lateMarkCount: 0,
      openSwapRequestCount: 1,
      gapCount: 0,
      canAssemble: true,
      assignedCount: expect.any(Number),
    });
    expect(published.json()).not.toHaveProperty('asking');

    const asking = (await getSchedule(seed.gamma.id, seed.october.id)).json();
    expect(asking).toMatchObject({
      ministry: { name: 'Gamma' },
      cycle: { name: 'October 2026', state: 'open' },
      stage: 'asking',
      openSwapRequestCount: 1,
      gapCount: 0,
      asking: { confirmed: 0, asked: 0 },
    });

    const past = (await getSchedule(seed.alpha.id, seed.september.id)).json();
    expect(past).toMatchObject({
      ministry: { name: 'Alpha' },
      cycle: { name: 'September 2026', state: 'past' },
      stage: 'to_prepare',
      lateMarkCount: 0,
      openSwapRequestCount: 0,
      gapCount: 0,
    });
  });
});

describe('GET /prepare/ministries/:ministryId/cycles-summary', () => {
  function listSummaries(ministryId: string) {
    return app.inject({
      method: 'GET',
      url: `/api/v1/prepare/ministries/${ministryId}/cycles-summary`,
    });
  }

  it("summarises every Open Cycle of the Church for one Ministry, oldest first, leaving out Draft, Past and other Churches' Cycles", async () => {
    const seed = await seedSchedulingPhase3Base();
    const november = await seedCycle({
      churchId: seed.churchAId,
      name: 'November 2026',
      month: '2026-11',
      lastDay: '30',
      state: 'open',
    });
    const october = await seedCycle({
      churchId: seed.churchAId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const december = await seedCycle({
      churchId: seed.churchAId,
      name: 'December 2026',
      month: '2026-12',
      lastDay: '31',
      state: 'open',
    });
    await seedCycle({
      churchId: seed.churchAId,
      name: 'September 2026',
      month: '2026-09',
      lastDay: '30',
      state: 'past-from-open',
    });
    await seedCycle({
      churchId: seed.churchAId,
      name: 'January 2027',
      month: '2027-01',
      lastDay: '31',
      state: 'draft',
    });
    await seedCycle({
      churchId: seed.churchBId,
      name: 'Other Church October',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    // October: one published and one asked participation, one block each.
    await seedParticipation({
      churchId: seed.churchAId,
      cycleId: october.id,
      ministryId: seed.ministryAId,
      state: 'published',
      startsAt: '2026-10-04T12:00:00.000Z',
      endsAt: '2026-10-04T14:00:00.000Z',
    });
    await seedParticipation({
      churchId: seed.churchAId,
      cycleId: october.id,
      ministryId: seed.ministryAId,
      state: 'availability_requested',
      startsAt: '2026-10-11T12:00:00.000Z',
      endsAt: '2026-10-11T14:00:00.000Z',
    });
    // November: every participation published, one opted out of its block.
    await seedParticipation({
      churchId: seed.churchAId,
      cycleId: november.id,
      ministryId: seed.ministryAId,
      state: 'published',
      startsAt: '2026-11-01T12:00:00.000Z',
      endsAt: '2026-11-01T14:00:00.000Z',
    });
    await seedParticipation({
      churchId: seed.churchAId,
      cycleId: november.id,
      ministryId: seed.ministryAId,
      state: 'published',
      serves: false,
      startsAt: '2026-11-08T12:00:00.000Z',
      endsAt: '2026-11-08T14:00:00.000Z',
    });
    // December: only another Ministry takes part.
    await seedParticipation({
      churchId: seed.churchAId,
      cycleId: december.id,
      ministryId: seed.ministryBId,
      state: 'preparing',
      startsAt: '2026-12-06T12:00:00.000Z',
      endsAt: '2026-12-06T14:00:00.000Z',
    });
    signIn({ userId: seed.adminUserId, churchId: seed.churchAId });

    const response = await listSummaries(seed.ministryAId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      cycles: [
        {
          cycleId: october.id,
          name: 'October 2026',
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          isPartOf: true,
          eventCount: 2,
          eventTimeBlockCount: 2,
          status: 'not_started',
          availabilityRequestedForAll: true,
          availabilityRequestedForAny: true,
        },
        {
          cycleId: november.id,
          name: 'November 2026',
          startDate: '2026-11-01',
          endDate: '2026-11-30',
          isPartOf: true,
          eventCount: 2,
          eventTimeBlockCount: 1,
          status: 'published',
          availabilityRequestedForAll: true,
          availabilityRequestedForAny: true,
        },
        {
          cycleId: december.id,
          name: 'December 2026',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          isPartOf: false,
          eventCount: 0,
          eventTimeBlockCount: 0,
          status: 'not_started',
          availabilityRequestedForAll: false,
          availabilityRequestedForAny: false,
        },
      ],
    });
  });

  it('answers 404 for a Ministry of another Church', async () => {
    const seed = await seedSchedulingPhase3Base();
    signIn({ userId: seed.adminUserId, churchId: seed.churchAId });

    const response = await listSummaries(seed.ministryBId);

    expect(response.statusCode).toBe(404);
    expect(response.json().error).toBe('NOT_FOUND');
  });
});

describe('GET /prepare/schedules firstSwapRequest', () => {
  const HOUR = 3_600_000;

  /** One Ministry with an open Swap request per offset, in hours from now. */
  async function seedRequests({
    churchId,
    cycleId,
    name,
    offsets,
  }: {
    churchId: string;
    cycleId: string;
    name: string;
    offsets: number[];
  }) {
    const ministry = await buildMinistry({ db, churchId, name });
    const { participation, block } = await seedParticipation({
      churchId,
      cycleId,
      ministryId: ministry.id,
      state: 'published',
      // The block holds every Shift, all of them still to start.
      startsAt: new Date(Date.now()).toISOString(),
      endsAt: new Date(Date.now() + 100 * HOUR).toISOString(),
    });
    const role = await seedRole({
      churchId,
      ministryId: ministry.id,
      name: `${name} role`,
    });
    const starts: string[] = [];
    for (const [index, offset] of offsets.entries()) {
      const startTime = new Date(Date.now() + offset * HOUR);
      starts.push(startTime.toISOString());
      const shift = await seedShift({
        churchId,
        participationId: participation.id,
        eventTimeBlockId: block.id,
        startTime,
        endTime: new Date(startTime.getTime() + HOUR),
        label: `Shift ${index}`,
      });
      const requirement = await seedRequirement({
        churchId,
        participationId: participation.id,
        shiftId: shift.id,
        roleId: role.id,
        peopleNeeded: 1,
      });
      const person = await seedVolunteerMembership({
        churchId,
        ministryId: ministry.id,
        name: `${name} ${index}`,
        email: `${name}-${index}@test.com`,
      });
      const assigned = await buildAssignment({
        db,
        churchId,
        participationId: participation.id,
        shiftId: shift.id,
        roleId: role.id,
        shiftRequirementId: requirement.id,
        volunteerId: person.volunteer.id,
        status: 'pending',
      });
      await db.insert(swapRequest).values({
        churchId,
        assignmentId: assigned.id,
        status: 'open',
        raisedBy: person.volunteer.userId,
      });
    }
    return { ministry, starts };
  }

  it('names the soonest request, among only the Ministries the reader reaches', async () => {
    const base = await seedSchedulingPhase3Base();
    const churchId = base.churchAId;
    const cycle = await seedCycle({
      churchId,
      name: 'October 2026',
      month: '2026-10',
      lastDay: '31',
      state: 'open',
    });
    const later = await seedRequests({
      churchId,
      cycleId: cycle.id,
      name: 'Alpha',
      offsets: [72],
    });
    const sooner = await seedRequests({
      churchId,
      cycleId: cycle.id,
      name: 'Beta',
      offsets: [48, 24],
    });
    signIn({
      userId: await seedMember({ churchId, accessLevel: 'admin' }),
      churchId,
    });

    expect((await listSchedules()).json().firstSwapRequest).toEqual({
      ministryId: sooner.ministry.id,
      ministryName: 'Beta',
      cycleId: cycle.id,
      count: 2,
      shiftStart: sooner.starts[1],
    });

    signIn({
      userId: await seedServingMember({
        churchId,
        ministryIds: [later.ministry.id],
        ministryAccessLevel: 'leader',
      }),
      churchId,
    });
    expect((await listSchedules()).json().firstSwapRequest).toMatchObject({
      ministryName: 'Alpha',
      count: 1,
      shiftStart: later.starts[0],
    });
  });

  it('is absent with no open request', async () => {
    const base = await seedSchedulingPhase3Base();
    signIn({ userId: base.adminUserId, churchId: base.churchAId });

    expect((await listSchedules()).json()).not.toHaveProperty(
      'firstSwapRequest',
    );
  });
});
