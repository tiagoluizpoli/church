import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  actuallyServes,
  cycle,
  ministry,
  ministryMembership,
  ministryParticipation,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  addMinutes,
  fromDate,
  parseTimeOfDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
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
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { MinistryController } from '@/modules/core/api/controllers/ministry-controller';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryManager } from '@/modules/core/application/db-ministry-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { IServedModule } from '@/modules/core/domain/contracts/application/served-module';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildParticipationInclusions,
  buildShift,
} from '@/seeds/builders/scheduling';
import {
  buildConfirmedAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const activeChurchResolver = { resolve: vi.fn() };

let app: FastifyTypedInstance;
const [scheduling] = buildDrizzleServedModules({ db: schedulingTestDb });
if (!scheduling) throw new Error('Scheduling is a served Module');
/** The Modules the Ministry manager calls; a test may add one that fails. */
const servedModules: IServedModule[] = [scheduling];
const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });

beforeAll(async () => {
  const db = schedulingTestDb;
  const ministryRepo = new DrizzleMinistryRepository({ db, reviewAnswers: [] });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Real manager, repositories and AuthorityService; only the session and
  // Active Church selection are seams.
  const controller = new MinistryController({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    ministryManager: new DbMinistryManager({
      ministryRepo,
      invitationRepo: new DrizzleMinistryInvitationRepository({
        db,
        config: appConfig,
      }),
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      unitOfWork,
      sectorRepo: new DrizzleSectorRepository({ db }),
      roleRepo: new DrizzleRoleRepository({ db }),
      servedModules,
    }),
    ministryInvitationManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        actorRepository: new DrizzleAuthorityActorResolver({ db }),
        scopeRepository: {} as never,
        ministryRepository: ministryRepo,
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

const CHURCH_A = '61111111-1111-4111-8111-111111111111';
const CHURCH_B = '62222222-2222-4222-8222-222222222222';

/** `leader` leads only Worship; `otherLeader` leads only Kids. */
type Persona = 'admin' | 'leader' | 'otherLeader' | 'volunteer' | 'member';

interface PersonaRecord {
  userId: string;
  volunteerId: string | null;
}

interface Fixture {
  personas: Record<Persona, PersonaRecord>;
  worshipId: string;
  kidsId: string;
  archivedId: string;
  foreignId: string;
}

let fixture: Fixture;

interface BuildPersonaInput {
  key: Persona;
  churchAccess: 'admin' | 'member';
  membership?: { ministryId: string; level: 'leader' | 'volunteer' };
}

async function buildPersona({
  key,
  churchAccess,
  membership,
}: BuildPersonaInput): Promise<PersonaRecord> {
  const db = schedulingTestDb;
  const userId = `ministry-${key}`;
  await buildUser({ db, id: userId, name: key, email: `${key}@test.com` });
  await buildChurchMembership({
    db,
    churchId: CHURCH_A,
    userId,
    accessLevel: churchAccess,
  });
  if (!membership) return { userId, volunteerId: null };
  const volunteer = await buildVolunteer({ db, churchId: CHURCH_A, userId });
  await buildMinistryMembership({
    db,
    churchId: CHURCH_A,
    volunteerId: volunteer.id,
    ministryId: membership.ministryId,
    ministryAccessLevel: membership.level,
    roleIds: [],
  });
  return { userId, volunteerId: volunteer.id };
}

async function seed(): Promise<Fixture> {
  const db = schedulingTestDb;
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'A',
    slug: 'ministry-a',
    timezone: 'America/Sao_Paulo',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'B',
    slug: 'ministry-b',
    timezone: 'UTC',
  });
  const worship = await buildMinistry({
    db,
    churchId: CHURCH_A,
    name: 'Worship',
  });
  const kids = await buildMinistry({ db, churchId: CHURCH_A, name: 'kids' });
  const archived = await buildMinistry({ db, churchId: CHURCH_A, name: 'Old' });
  await db
    .update(ministry)
    .set({ deletedAt: new Date() })
    .where(eq(ministry.id, archived.id));
  const foreign = await buildMinistry({
    db,
    churchId: CHURCH_B,
    name: 'Foreign',
  });
  return {
    worshipId: worship.id,
    kidsId: kids.id,
    archivedId: archived.id,
    foreignId: foreign.id,
    personas: {
      admin: await buildPersona({ key: 'admin', churchAccess: 'admin' }),
      leader: await buildPersona({
        key: 'leader',
        churchAccess: 'member',
        membership: { ministryId: worship.id, level: 'leader' },
      }),
      otherLeader: await buildPersona({
        key: 'otherLeader',
        churchAccess: 'member',
        membership: { ministryId: kids.id, level: 'leader' },
      }),
      volunteer: await buildPersona({
        key: 'volunteer',
        churchAccess: 'member',
        membership: { ministryId: worship.id, level: 'volunteer' },
      }),
      member: await buildPersona({ key: 'member', churchAccess: 'member' }),
    },
  };
}

function signIn(persona: Persona) {
  const { userId, volunteerId } = fixture.personas[persona];
  mockGetSession.mockResolvedValue({
    user: { id: userId },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: CHURCH_A,
    volunteerId,
    autoSelected: false,
  });
}

beforeEach(async () => {
  fixture = await seed();
});

const PT_BR = { locale: 'pt-BR' as const };

function list() {
  return app.inject({ method: 'GET', url: '/api/v1/ministries' });
}

function detail(ministryId: string) {
  return app.inject({ method: 'GET', url: `/api/v1/ministries/${ministryId}` });
}

function create(payload: unknown) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/ministries',
    payload: payload as never,
  });
}

function rename(ministryId: string, payload: unknown) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/ministries/${ministryId}`,
    payload: payload as never,
  });
}

async function listedNames() {
  const res = await list();
  return res
    .json()
    .ministries.map((item: { name: string }) => item.name) as string[];
}

describe('GET /ministries', () => {
  it('lists every active Church Ministry alphabetically, ignoring case, for an admin without a Volunteer profile', async () => {
    signIn('admin');

    expect(await listedNames()).toEqual(['kids', 'Worship']);
  });

  it('lists a one-row list for a leader of one Ministry', async () => {
    signIn('leader');

    expect(await listedNames()).toEqual(['Worship']);
  });

  it.each([
    'volunteer',
    'member',
  ] as const)('refuses a %s with 403', async (persona) => {
    signIn(persona);

    expect((await list()).statusCode).toBe(403);
  });
});

describe('GET /ministries/:ministryId', () => {
  it('returns any active Ministry to an admin and the led one to its leader', async () => {
    signIn('admin');
    expect((await detail(fixture.kidsId)).json()).toMatchObject({
      id: fixture.kidsId,
      name: 'kids',
    });

    signIn('leader');
    expect((await detail(fixture.worshipId)).json()).toMatchObject({
      id: fixture.worshipId,
      name: 'Worship',
    });
  });

  it('answers the same 404 for another Ministry, an archived, a foreign, a missing and a malformed id', async () => {
    signIn('leader');
    expect((await detail(fixture.kidsId)).statusCode).toBe(404);

    signIn('admin');
    for (const id of [fixture.archivedId, fixture.foreignId, randomUUID()]) {
      const res = await detail(id);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({
        error: 'NOT_FOUND',
        message: m.error_not_found({}, PT_BR),
      });
    }
    // A malformed id fails validation (#1221).
    const malformed = await detail('nope');
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error({}, PT_BR),
    });
  });

  it('refuses a Volunteer with 403 before looking the Ministry up', async () => {
    signIn('volunteer');

    expect((await detail(fixture.worshipId)).statusCode).toBe(403);
    expect((await detail(randomUUID())).statusCode).toBe(403);
  });
});

describe('POST /ministries', () => {
  it('creates a trimmed Ministry for an admin without a Volunteer profile and lists it', async () => {
    signIn('admin');

    const res = await create({ name: '  Media  ' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ churchId: CHURCH_A, name: 'Media' });
    expect(await listedNames()).toEqual(['kids', 'Media', 'Worship']);
  });

  it.each([
    'leader',
    'volunteer',
    'member',
  ] as const)('refuses a %s with 403 and creates nothing', async (persona) => {
    signIn(persona);

    expect((await create({ name: 'Media' })).statusCode).toBe(403);
    signIn('admin');
    expect(await listedNames()).toEqual(['kids', 'Worship']);
  });

  it.each([
    { name: '   ' },
    { name: 'x'.repeat(256) },
    {},
  ])('refuses %j with 422 VALIDATION_ERROR', async (payload) => {
    signIn('admin');

    const res = await create(payload);

    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe('VALIDATION_ERROR');
  });

  it('refuses an active case-insensitive duplicate with a localized 409, but reuses an archived name', async () => {
    signIn('admin');

    const res = await create({ name: ' WORSHIP ' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: 'MINISTRY_NAME_IN_USE',
      message: m.error_ministry_name_in_use({}, PT_BR),
    });
    expect((await create({ name: 'old' })).statusCode).toBe(201);
  });

  it('gives a new Ministry its serving Scheduling part', async () => {
    signIn('admin');

    const res = await create({ name: 'Media' });

    expect(res.statusCode).toBe(201);
    const ministryId = MinistryId.from(res.json().id);
    const serving = await unitOfWork.run((tx) =>
      scheduling.listServingMinistries({
        churchId: ChurchId.from(CHURCH_A),
        ministryIds: [ministryId],
        tx,
      }),
    );
    expect(serving).toEqual([ministryId]);
  });

  it('creates no Ministry when a served Module fails after Scheduling wrote its part', async () => {
    signIn('admin');
    const failing: IServedModule = {
      module: 'failing',
      onMinistryCreated: () => Promise.reject(new Error('Part not written')),
      listServingMinistries: () => Promise.resolve([]),
      listHeldCycles: () => Promise.resolve([]),
      listWorkingMinutes: () => Promise.resolve([]),
    };
    servedModules.push(failing);

    try {
      expect((await create({ name: 'Media' })).statusCode).toBe(500);
    } finally {
      servedModules.pop();
    }
    expect(await listedNames()).toEqual(['kids', 'Worship']);
    expect((await create({ name: 'Media' })).statusCode).toBe(201);
  });

  it('lets exactly one of two concurrent case-variant creates win', async () => {
    signIn('admin');

    const results = await Promise.all([
      create({ name: 'Race' }),
      create({ name: 'RACE' }),
    ]);

    expect(results.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await listedNames()).toHaveLength(3);
  });
});

describe('PATCH /ministries/:ministryId', () => {
  it('renames the same identity, which the list and detail then show', async () => {
    signIn('admin');

    const res = await rename(fixture.worshipId, { name: ' Praise ' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: fixture.worshipId, name: 'Praise' });
    expect((await detail(fixture.worshipId)).json().name).toBe('Praise');
    expect(await listedNames()).toEqual(['kids', 'Praise']);
  });

  it('saves an unchanged name and a case-only change', async () => {
    signIn('admin');

    expect((await rename(fixture.kidsId, { name: 'kids' })).statusCode).toBe(
      200,
    );
    const res = await rename(fixture.kidsId, { name: 'Kids' });

    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe('Kids');
  });

  it('refuses another active Ministry name ignoring case with 409, but allows an archived one', async () => {
    signIn('admin');

    const res = await rename(fixture.kidsId, { name: 'worship' });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('MINISTRY_NAME_IN_USE');
    expect((await rename(fixture.kidsId, { name: 'OLD' })).statusCode).toBe(
      200,
    );
  });

  it('lets exactly one of two concurrent renames to the same name win', async () => {
    signIn('admin');

    const results = await Promise.all([
      rename(fixture.kidsId, { name: 'Youth' }),
      rename(fixture.worshipId, { name: 'youth' }),
    ]);

    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409]);
  });

  it('refuses the leader of the target Ministry with 403', async () => {
    signIn('leader');

    expect(
      (await rename(fixture.worshipId, { name: 'Praise' })).statusCode,
    ).toBe(403);
  });

  it('answers 404 for an archived or foreign Ministry and 422 for a blank name', async () => {
    signIn('admin');

    expect((await rename(fixture.archivedId, { name: 'New' })).statusCode).toBe(
      404,
    );
    expect((await rename(fixture.foreignId, { name: 'New' })).statusCode).toBe(
      404,
    );
    expect((await rename(fixture.kidsId, { name: ' ' })).statusCode).toBe(422);
  });
});

describe('authentication', () => {
  it('answers 401 without a session on every endpoint', async () => {
    mockGetSession.mockResolvedValue(null as never);

    const responses = await Promise.all([
      list(),
      detail(fixture.worshipId),
      create({ name: 'Media' }),
      rename(fixture.worshipId, { name: 'Media' }),
    ]);

    expect(responses.map((res) => res.statusCode)).toEqual([
      401, 401, 401, 401,
    ]);
  });
});

describe('POST /ministries/:ministryId/archive', () => {
  const NOW = fromDate({ date: new Date('2026-06-10T12:00:00.000Z') });
  const at = (minutes: number) => addMinutes({ instant: NOW, minutes });

  function archive(ministryId: string) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/ministries/${ministryId}/archive`,
    });
  }

  interface ParticipateInput {
    ministryId: string;
    cycleName: string;
    startMinutes: number;
    endMinutes: number;
    status?: 'draft' | 'scheduled' | 'cancelled' | 'past';
    /** `false` is "Não serve": a participation that includes no block. */
    serves?: boolean;
  }

  /** A Cycle (one per name) with one Event the Ministry participates in. */
  async function participate({
    ministryId,
    cycleName,
    startMinutes,
    endMinutes,
    status = 'scheduled',
    serves = true,
  }: ParticipateInput) {
    const db = schedulingTestDb;
    const existing = await db
      .select()
      .from(cycle)
      .where(eq(cycle.name, cycleName));
    const cycleRow =
      existing[0] ??
      (await buildCycle({
        db,
        churchId: CHURCH_A,
        name: cycleName,
        // Cycles of a Church may not overlap; the Event dates are what count.
        startDate: `${2030 + cycleCount}-01-01` as never,
        endDate: `${2030 + cycleCount++}-12-31` as never,
        state: 'open',
      }));
    const eventRow = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycleRow.id,
      title: `${cycleName} event`,
      start: at(startMinutes),
      end: at(endMinutes),
      status,
    });
    const block = serves
      ? await buildEventTimeBlock({
          db,
          churchId: CHURCH_A,
          eventId: eventRow.id,
          start: at(startMinutes),
          end: at(endMinutes),
        })
      : null;
    const participation = await buildMinistryParticipation({
      db,
      churchId: CHURCH_A,
      ministryId,
      eventId: eventRow.id,
      state: 'preparing',
      eventTimeBlockIds: block ? [block.id] : [],
    });
    return {
      cycleId: cycleRow.id,
      eventId: eventRow.id,
      blockId: block?.id ?? '',
      participationId: participation.id,
    };
  }

  let cycleCount = 0;

  beforeEach(() => {
    cycleCount = 0;
    setTestClock({ instant: NOW });
  });

  afterEach(() => {
    resetClock();
  });

  it('archives a Ministry with only past participation for an admin without a Volunteer profile', async () => {
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'May',
      startMinutes: -120,
      endMinutes: 0,
    });
    signIn('admin');

    const res = await archive(fixture.worshipId);

    expect(res.statusCode).toBe(204);
    expect(await listedNames()).toEqual(['kids']);
    expect((await detail(fixture.worshipId)).statusCode).toBe(404);
    expect((await archive(fixture.worshipId)).statusCode).toBe(404);
  });

  it('archives a Ministry that is only "Não serve" in upcoming Events', async () => {
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'June',
      startMinutes: 60,
      endMinutes: 120,
      serves: false,
    });
    signIn('admin');

    const res = await archive(fixture.worshipId);

    expect(res.statusCode).toBe(204);
    expect(await listedNames()).toEqual(['kids']);
  });

  it('keeps the identity, name, memberships and participation for historical reads, and frees the name', async () => {
    const { eventId } = await participate({
      ministryId: fixture.worshipId,
      cycleName: 'May',
      startMinutes: -120,
      endMinutes: -60,
    });
    signIn('admin');

    expect((await archive(fixture.worshipId)).statusCode).toBe(204);

    const historical = await new DrizzleMinistryRepository({
      db: schedulingTestDb,
      reviewAnswers: [],
    }).getById({ churchId: CHURCH_A as never, id: fixture.worshipId as never });
    expect(historical.name).toBe('Worship');
    expect(historical.deletedAt).toEqual(NOW);
    const memberships = await schedulingTestDb
      .select()
      .from(ministryMembership)
      .where(eq(ministryMembership.ministryId, fixture.worshipId));
    expect(memberships).toHaveLength(2);
    const participations = await schedulingTestDb
      .select()
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, eventId));
    expect(participations).toHaveLength(1);
    expect((await create({ name: 'worship' })).statusCode).toBe(201);
  });

  it('refuses with the distinct Cycles it serves in future, ongoing and stale-status Events, localized', async () => {
    const june = await participate({
      ministryId: fixture.worshipId,
      cycleName: 'June',
      startMinutes: 60,
      endMinutes: 120,
    });
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'June',
      startMinutes: 1440,
      endMinutes: 1500,
      serves: false,
    });
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'Cancelled',
      startMinutes: 1440,
      endMinutes: 1500,
      status: 'cancelled',
    });
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'Not served',
      startMinutes: 60,
      endMinutes: 120,
      serves: false,
    });
    const ongoing = await participate({
      ministryId: fixture.worshipId,
      cycleName: 'Ongoing',
      startMinutes: -30,
      endMinutes: 1,
      status: 'past',
    });
    await participate({
      ministryId: fixture.worshipId,
      cycleName: 'Ended',
      startMinutes: -60,
      endMinutes: 0,
      status: 'scheduled',
    });
    await participate({
      ministryId: fixture.kidsId,
      cycleName: 'Kids only',
      startMinutes: 60,
      endMinutes: 120,
    });
    const [membership] = await schedulingTestDb
      .select()
      .from(ministryMembership)
      .where(eq(ministryMembership.ministryId, fixture.worshipId));
    const answered = await buildShift({
      db: schedulingTestDb,
      churchId: CHURCH_A,
      participationId: june.participationId,
      eventTimeBlockId: june.blockId,
      start: at(60),
      end: at(120),
    });
    const check = await buildConfirmedAvailabilityCheck({
      db: schedulingTestDb,
      churchId: CHURCH_A,
      cycleId: june.cycleId,
      ministryMembershipId: membership?.id ?? '',
      id: randomUUID(),
      confirmedAt: NOW,
    });
    await buildUnavailableShift({
      db: schedulingTestDb,
      churchId: CHURCH_A,
      availabilityCheckId: check.id,
      shiftId: answered.id,
    });
    signIn('admin');

    const res = await archive(fixture.worshipId);

    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body).toMatchObject({
      error: 'MINISTRY_IN_USE',
      message: m.error_ministry_in_use({}, PT_BR),
    });
    expect(
      [...body.blockers].sort((a, b) => a.cycleName.localeCompare(b.cycleName)),
    ).toEqual([
      {
        kind: 'cycle',
        ministryId: fixture.worshipId,
        ministryName: 'Worship',
        cycleId: june.cycleId,
        cycleName: 'June',
        held: true,
      },
      {
        kind: 'cycle',
        ministryId: fixture.worshipId,
        ministryName: 'Worship',
        cycleId: ongoing.cycleId,
        cycleName: 'Ongoing',
        held: false,
      },
    ]);
    expect(await listedNames()).toEqual(['kids', 'Worship']);
  });

  it('removes the management navigation of a leader whose only Ministry was archived', async () => {
    signIn('admin');
    expect((await archive(fixture.worshipId)).statusCode).toBe(204);

    signIn('leader');
    expect((await list()).statusCode).toBe(403);
    expect((await detail(fixture.worshipId)).statusCode).toBe(403);
  });

  it.each([
    'leader',
    'volunteer',
    'member',
  ] as const)('refuses a %s with 403 and archives nothing', async (persona) => {
    signIn(persona);

    expect((await archive(fixture.worshipId)).statusCode).toBe(403);
    signIn('admin');
    expect(await listedNames()).toEqual(['kids', 'Worship']);
  });

  it('answers 404 for an archived, foreign, missing or malformed Ministry and 401 without a session', async () => {
    signIn('admin');
    for (const id of [fixture.archivedId, fixture.foreignId, randomUUID()]) {
      expect((await archive(id)).statusCode).toBe(404);
    }
    // A malformed id fails validation (#1221).
    const malformed = await archive('nope');
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error({}, PT_BR),
    });

    mockGetSession.mockResolvedValue(null as never);
    expect((await archive(fixture.worshipId)).statusCode).toBe(401);
  });

  it('waits for an in-flight serving write and then refuses with its Cycle', async () => {
    const db = schedulingTestDb;
    const cycleRow = await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Racing',
      startDate: '2026-01-01' as never,
      endDate: '2026-12-31' as never,
      state: 'open',
    });
    const eventRow = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycleRow.id,
      title: 'Racing event',
      start: at(60),
      end: at(120),
      status: 'scheduled',
    });
    signIn('admin');
    const unitOfWork = new DrizzleUnitOfWork({ db });
    const planning = new DrizzleMinistryParticipationRepository({ db });
    let release!: () => void;
    let seeded!: () => void;
    const seededSignal = new Promise<void>((resolve) => {
      seeded = resolve;
    });

    const seeding = unitOfWork.run(async (tx) => {
      await planning.seedParticipations({
        churchId: CHURCH_A as never,
        cycleId: eventRow.cycleId as never,
        eventId: eventRow.id as never,
        tx,
      });
      // Only serving blocks archiving, so the in-flight write serves a block.
      const writer = getClient({ db, tx });
      const block = await buildEventTimeBlock({
        db: writer,
        churchId: CHURCH_A,
        eventId: eventRow.id,
        start: at(60),
        end: at(120),
      });
      const [participation] = await writer
        .select({ id: ministryParticipation.id })
        .from(ministryParticipation)
        .where(eq(ministryParticipation.ministryId, fixture.worshipId));
      await buildParticipationInclusions({
        db: writer,
        churchId: CHURCH_A,
        participationId: participation?.id ?? '',
        eventTimeBlockIds: [block.id],
      });
      seeded();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await seededSignal;
    const archiving = archive(fixture.worshipId);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await seeding;
    const res = await archiving;

    expect(res.statusCode).toBe(409);
    expect(res.json().blockers).toEqual([
      expect.objectContaining({ cycleId: cycleRow.id, cycleName: 'Racing' }),
    ]);
  });

  it('makes a new-use write that waited on an in-flight archive leave the Ministry out', async () => {
    const db = schedulingTestDb;
    const cycleRow = await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Racing',
      startDate: '2026-01-01' as never,
      endDate: '2026-12-31' as never,
      state: 'draft',
    });
    const eventRow = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycleRow.id,
      title: 'Racing event',
      start: at(60),
      end: at(120),
      status: 'draft',
    });
    const unitOfWork = new DrizzleUnitOfWork({ db });
    const ministryRepo = new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    });
    const planning = new DrizzleMinistryParticipationRepository({ db });
    let release!: () => void;
    let archived!: () => void;
    const archivedSignal = new Promise<void>((resolve) => {
      archived = resolve;
    });
    const scope = {
      churchId: CHURCH_A as never,
      ministryId: fixture.worshipId as never,
    };

    // The archive transaction's own steps, paused before commit.
    const archiving = unitOfWork.run(async (tx) => {
      await ministryRepo.lockActive({ ...scope, strength: 'update', tx });
      await ministryRepo.archive({ ...scope, archivedAt: NOW, tx });
      archived();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await archivedSignal;
    const seeding = planning.seedParticipations({
      churchId: CHURCH_A as never,
      cycleId: eventRow.cycleId as never,
      eventId: eventRow.id as never,
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await archiving;
    await seeding;

    const seededMinistries = await db
      .select({ ministryId: ministryParticipation.ministryId })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, eventRow.id));
    expect(seededMinistries).toEqual([{ ministryId: fixture.kidsId }]);
  });

  it("makes Open's copy of the usual serves that waited on an in-flight archive leave the Ministry out", async () => {
    const db = schedulingTestDb;
    const template = await buildEventTemplate({
      db,
      churchId: CHURCH_A,
      name: 'Racing template',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Service',
          startTime: parseTimeOfDay({ value: '10:00' }),
          endTime: parseTimeOfDay({ value: '11:00' }),
        },
      ],
    });
    const [templateBlock] = template.blocks;
    if (!templateBlock) throw new Error('template block');
    for (const ministryId of [fixture.worshipId, fixture.kidsId]) {
      await buildUsualSetup({
        db,
        churchId: CHURCH_A,
        ministryId,
        sourceTemplateTimeBlockId: templateBlock.id,
        id: randomUUID(),
        serves: true,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [],
      });
    }
    const cycleRow = await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Racing',
      startDate: '2026-01-01' as never,
      endDate: '2026-12-31' as never,
      state: 'draft',
    });
    const eventRow = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycleRow.id,
      title: 'Racing event',
      start: at(60),
      end: at(120),
      status: 'draft',
    });
    const block = await buildEventTimeBlock({
      db,
      churchId: CHURCH_A,
      eventId: eventRow.id,
      sourceTemplateTimeBlockId: templateBlock.id,
      start: at(60),
      end: at(120),
    });
    const unitOfWork = new DrizzleUnitOfWork({ db });
    const ministryRepo = new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    });
    let release!: () => void;
    let archived!: () => void;
    const archivedSignal = new Promise<void>((resolve) => {
      archived = resolve;
    });
    const scope = {
      churchId: CHURCH_A as never,
      ministryId: fixture.worshipId as never,
    };

    // The archive transaction's own steps, paused before commit.
    const archiving = unitOfWork.run(async (tx) => {
      await ministryRepo.lockActive({ ...scope, strength: 'update', tx });
      await ministryRepo.archive({ ...scope, archivedAt: NOW, tx });
      archived();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await archivedSignal;
    const copying = unitOfWork.run((tx) =>
      new DrizzleActuallyServesRepository({ db }).copyUsual({
        churchId: CHURCH_A as never,
        eventTimeBlockIds: [block.id as never],
        listServing: ({ ministryIds }) =>
          scheduling.listServingMinistries({
            churchId: CHURCH_A as never,
            ministryIds,
            tx,
          }),
        tx,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await archiving;
    await copying;

    const serving = await db
      .select({ ministryId: actuallyServes.ministryId })
      .from(actuallyServes)
      .where(eq(actuallyServes.eventTimeBlockId, block.id));
    expect(serving).toEqual([{ ministryId: fixture.kidsId }]);
  });

  it('keeps an archived Ministry out of fresh Cycle seeding', async () => {
    const db = schedulingTestDb;
    signIn('admin');
    expect((await archive(fixture.worshipId)).statusCode).toBe(204);
    const cycleRow = await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Later',
      startDate: '2026-01-01' as never,
      endDate: '2026-12-31' as never,
      state: 'draft',
    });
    const eventRow = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycleRow.id,
      title: 'Later event',
      start: at(60),
      end: at(120),
      status: 'draft',
    });

    await new DrizzleMinistryParticipationRepository({ db }).seedParticipations(
      {
        churchId: CHURCH_A as never,
        cycleId: eventRow.cycleId as never,
        eventId: eventRow.id as never,
      },
    );

    const seededMinistries = await db
      .select({ ministryId: ministryParticipation.ministryId })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, eventRow.id));
    expect(seededMinistries).toEqual([{ ministryId: fixture.kidsId }]);
  });
});
