import {
  actuallyServes,
  cycle,
  event,
  ministry,
  outboxMessage,
  shift,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  resetClock,
  setTestClock,
  toInstant,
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
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { DbEventTemplateManager } from '@/modules/core/application/db-event-template-manager';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { DbSetupProgressManager } from '@/modules/core/application/db-setup-progress-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleSetupProgressRepository } from '@/modules/core/infrastructure/repositories/drizzle-setup-progress.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  type SeededCycleLifecycle,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { ChurchAdminControllers } from '@/tests/test-support/church-admin-controllers';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';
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
const actorRepository = { resolveActor: vi.fn() };
const db = schedulingTestDb;

/** Church A is America/Sao_Paulo (UTC-3, no DST). */
const CHURCH_TIME_ZONE = 'America/Sao_Paulo';
const CHURCH_OCTOBER_1_NOON = '2026-10-01T15:00:00.000Z';
/** Holds two Sundays: 2026-10-18 and its last day, 2026-10-25. */
const CYCLE_START = '2026-10-12';
const CYCLE_END = '2026-10-25';
const SUNDAY = 0;
/** The Church day after CYCLE_END, when the Cycle resolves to Past. */
const AFTER_CYCLE_END = '2026-10-26T15:00:00.000Z';

let app: FastifyTypedInstance;

beforeAll(async () => {
  const churchRepository = new DrizzleChurchRepository({ db });
  const cycleRepository = new DrizzleCycleRepository({ db });
  const eventRepository = new DrizzlePlanningEventRepository({ db });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const templateRepository = new DrizzleEventTemplateRepository({ db });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new ChurchAdminControllers({
    sessionGateway: testSessionGateway(),
    cycleManager: new DbCycleManager({
      cycleRepository,
      eventRepository,
      churchRepository,
      unitOfWork,
      actuallyServesRepository: new DrizzleActuallyServesRepository({ db }),
      calendarChanges: buildDrizzleCalendarChanges({ db }),
      servedModules: buildDrizzleServedModules({ db }),
    }),
    planningEventManager: new DbPlanningEventManager({
      cycleEventGenerator: new CycleEventGenerator(),
      calendarChanges: buildDrizzleCalendarChanges({ db }),
      cycleRepository,
      eventRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
      templateRepository,
      churchRepository,
      unitOfWork,
      eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db }),
    }),
    eventTemplateManager: new DbEventTemplateManager({
      templateRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
      unitOfWork,
    }),
    activeChurchResolver: activeChurchResolver as never,
    usualSetupManager: {} as never,
    setupProgressManager: new DbSetupProgressManager({
      setupProgressRepository: new DrizzleSetupProgressRepository({ db }),
    }),
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        permissionCatalog,
        actorRepository: actorRepository as never,
        scopeRepository: {} as never,
        ministryRepository: {} as never,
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
  setTestClock({ instant: parseInstant({ value: CHURCH_OCTOBER_1_NOON }) });
  await resetSchedulingPhase3Db();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetClock();
});

type Persona = 'admin' | 'member';

interface SignInInput {
  persona?: Persona;
}

/**
 * The signed-in ChurchAdmin of Church A has no Volunteer profile on the
 * request (the seeded admin also leads Ministry A, which is a leadership fact
 * N2 reads, not an authorization one).
 */
async function signIn({ persona = 'admin' }: SignInInput = {}) {
  const seed = await seedSchedulingPhase3Base();
  const churchId = ChurchId.from(seed.churchAId);
  mockGetSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: null },
  } as never);
  // As in production, the request carries the caller the resolution read.
  const actor = {
    userId: UserId.from(seed.adminUserId),
    activeChurchId: churchId,
    volunteerId: null,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: persona === 'admin' ? ['admin'] : [],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: [],
  };
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: seed.churchAId,
    volunteerId: null,
    autoSelected: false,
    actor,
  });
  actorRepository.resolveActor.mockResolvedValue(actor);
  return seed;
}

interface SeedCycleInput {
  churchId: string;
  state?: SeededCycleLifecycle;
}

function seedCycle({ churchId, state = 'draft' }: SeedCycleInput) {
  return buildCycle({
    db,
    churchId,
    name: 'October',
    state,
    startDate: parseCalendarDay({ value: CYCLE_START }),
    endDate: parseCalendarDay({ value: CYCLE_END }),
  });
}

interface LocalInput {
  day: string;
  time: string;
}

/** A Church-local wall clock in São Paulo, as the wire Instant. */
function local({ day, time }: LocalInput): string {
  return toInstant({
    day: parseCalendarDay({ value: day }),
    time: parseTimeOfDay({ value: time }),
    timeZone: CHURCH_TIME_ZONE,
  });
}

interface RequestInput {
  cycleId: string;
  locale?: 'en' | 'pt-BR';
}

function cookies(locale?: 'en' | 'pt-BR') {
  return locale ? { [testLocale.localeCookieName]: locale } : {};
}

function getSummary({ cycleId, locale }: RequestInput) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/admin/cycles/${cycleId}/open-summary`,
    cookies: cookies(locale),
  });
}

function open({ cycleId, locale }: RequestInput) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/open`,
    cookies: cookies(locale),
  });
}

/** A one-off evening Event on the Cycle's first Wednesday. */
function postEvening({ cycleId }: RequestInput) {
  const start = local({ day: '2026-10-14', time: '19:00' });
  const end = local({ day: '2026-10-14', time: '21:00' });
  return app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/events`,
    payload: {
      title: 'Evening service',
      start,
      end,
      eventTimeBlocks: [
        { label: 'Evening service', startTime: start, endTime: end },
      ],
    },
  });
}

interface ApplySundayInput {
  churchId: string;
  cycleId: string;
}

/** Applies a Sunday 09–12 template: two Events with one template-sourced block. */
async function applySunday({ churchId, cycleId }: ApplySundayInput) {
  const sunday = await buildEventTemplate({
    db,
    churchId,
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [SUNDAY] },
    blocks: [
      {
        label: 'Service',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '12:00' }),
      },
    ],
  });
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/apply-templates`,
    payload: { templateIds: [sunday.template.id] },
  });
  expect(response.statusCode).toBe(201);
  const [block] = sunday.blocks;
  if (!block) throw new Error('Sunday block');
  return { block };
}

/** Listing resolves every elapsed Cycle to Past. */
function listCycles() {
  return app.inject({ method: 'GET', url: '/api/v1/admin/cycles' });
}

async function cycleState(cycleId: string) {
  const [row] = await db
    .select({ state: cycle.state })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  const events = await db
    .select({ status: event.status })
    .from(event)
    .where(eq(event.cycleId, cycleId));
  return {
    state: row?.state,
    events: [...new Set(events.map(({ status }) => status))].sort(),
  };
}

/** The Church's durable Open history, read through the setup-progress seam. */
async function everOpened(): Promise<boolean> {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/setup-progress',
  });
  return response.json().hasEverOpenedCycle;
}

interface QueuedNotification {
  userId: string;
  kind: string;
  data: { cycleId: string; ministryIds: string[] };
}

/** Each queued N2 as recipient → captured identifiers, in recipient order. */
async function queuedNotifications(): Promise<QueuedNotification[]> {
  const rows = await db.select().from(outboxMessage);
  return rows
    .filter(
      (row) =>
        (row.payload as { kind: string }).kind === 'cycle_ready_to_prepare',
    )
    .map((row) => {
      const payload = row.payload as {
        to: { userId: string };
        kind: string;
        data: QueuedNotification['data'];
      };
      return {
        userId: payload.to.userId,
        kind: payload.kind,
        data: {
          ...payload.data,
          ministryIds: [...payload.data.ministryIds].sort(),
        },
      };
    })
    .sort((left, right) => left.userId.localeCompare(right.userId));
}

async function staffingCounts() {
  const [inclusions, shifts] = await Promise.all([
    db.select().from(actuallyServes),
    db.select().from(shift),
  ]);
  return { inclusions: inclusions.length, shifts: shifts.length };
}

interface LeaderInput {
  churchId: string;
  userId: string;
  ministryIds: string[];
  status?: 'active' | 'inactive';
  ministryAccessLevel?: 'leader' | 'volunteer';
  retired?: boolean;
}

/** A Church member whose current profile holds these memberships. */
async function seedMember({
  churchId,
  userId,
  ministryIds,
  status = 'active',
  ministryAccessLevel = 'leader',
  retired = false,
}: LeaderInput) {
  await buildUser({
    db,
    id: userId,
    name: userId,
    email: `${userId}@test.com`,
  });
  await buildChurchMembership({ db, churchId, userId, accessLevel: 'member' });
  const volunteer = await buildVolunteer({
    db,
    churchId,
    userId,
    leftAt: retired
      ? parseInstant({ value: '2026-09-01T00:00:00.000Z' })
      : undefined,
  });
  for (const ministryId of ministryIds) {
    await buildMinistryMembership({
      db,
      churchId,
      ministryId,
      volunteerId: volunteer.id,
      ministryAccessLevel,
      status,
      roleIds: [],
    });
  }
}

describe('GET /admin/cycles/:cycleId/open-summary', () => {
  it('counts Draft Events and the distinct active Ministries the Usual setup would pre-fill', async () => {
    const seed = await signIn();
    const churchId = seed.churchAId;
    // Ministry A (seeded) is all_out with no setup: not pre-filled.
    // The all_in Ministries below are deliberate: they cover the dormant
    // all_in fallback, not the product default (all_out).
    const allIn = await buildMinistry({
      db,
      churchId,
      name: 'All in',
      defaultDirection: 'all_in',
    });
    const served = await buildMinistry({ db, churchId, name: 'Served' });
    const optedOut = await buildMinistry({
      db,
      churchId,
      name: 'Opted out',
      defaultDirection: 'all_in',
    });
    const archived = await buildMinistry({
      db,
      churchId,
      name: 'Archived',
      defaultDirection: 'all_in',
    });
    const target = await seedCycle({ churchId });
    const { block } = await applySunday({ churchId, cycleId: target.id });
    for (const [ministryId, serves] of [
      [served.id, true],
      [optedOut.id, false],
    ] as const) {
      await buildUsualSetup({
        db,
        churchId,
        ministryId,
        sourceTemplateTimeBlockId: block.id,
        id: crypto.randomUUID(),
        serves,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [],
      });
    }
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, archived.id));
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    const response = await getSummary({ cycleId: target.id });

    expect(response.statusCode).toBe(200);
    // Two Sundays and the one-off Event; All in and Served pre-fill, once each.
    expect(response.json()).toEqual({
      eventCount: 3,
      prefilledMinistryCount: 2,
    });
    expect(allIn.id).toBeDefined();
    expect(await staffingCounts()).toEqual({ inclusions: 0, shifts: 0 });
    expect(await queuedNotifications()).toEqual([]);
  });

  it('refuses an empty Draft with EMPTY_CYCLE and an Open or Past Cycle with ILLEGAL_STATE_TRANSITION', async () => {
    const seed = await signIn();
    const empty = await seedCycle({ churchId: seed.churchAId });
    const opened = await buildCycle({
      db,
      churchId: seed.churchAId,
      name: 'Open',
      state: 'open',
      startDate: parseCalendarDay({ value: '2026-11-01' }),
      endDate: parseCalendarDay({ value: '2026-11-07' }),
    });

    const refusal = await getSummary({ cycleId: empty.id, locale: 'pt-BR' });
    const repeated = await getSummary({ cycleId: opened.id });

    expect(refusal.statusCode).toBe(409);
    expect(refusal.json()).toEqual({
      error: 'EMPTY_CYCLE',
      message: m.error_empty_cycle({}, { locale: 'pt-BR' }),
    });
    expect(repeated.statusCode).toBe(409);
    expect(repeated.json()).toMatchObject({
      error: 'ILLEGAL_STATE_TRANSITION',
    });
  });

  it('answers 401 signed out, 403 without the capability and the same 404 for missing and foreign Cycles', async () => {
    const seed = await signIn({ persona: 'member' });
    const target = await seedCycle({ churchId: seed.churchAId });
    const foreign = await seedCycle({ churchId: seed.churchBId });

    expect((await getSummary({ cycleId: target.id })).statusCode).toBe(403);
    expect((await open({ cycleId: target.id })).statusCode).toBe(403);

    const admin = {
      userId: UserId.from(seed.adminUserId),
      activeChurchId: ChurchId.from(seed.churchAId),
      volunteerId: null,
      churchMembership: churchMembershipFact({
        churchId: ChurchId.from(seed.churchAId),
        memberId: 'member_1',
        accessRoles: ['admin'],
        modulesOn: ['scheduling'],
      }),
      ministryMemberships: [],
    };
    activeChurchResolver.resolve.mockResolvedValue({
      status: 'resolved',
      churchId: seed.churchAId,
      volunteerId: null,
      autoSelected: false,
      actor: admin,
    });
    const missing = await getSummary({ cycleId: crypto.randomUUID() });
    const foreignSummary = await getSummary({ cycleId: foreign.id });
    const foreignOpen = await open({ cycleId: foreign.id });
    expect([
      missing.statusCode,
      foreignSummary.statusCode,
      foreignOpen.statusCode,
    ]).toEqual([404, 404, 404]);
    expect(foreignSummary.json()).toEqual(missing.json());

    mockGetSession.mockResolvedValue(null as never);
    expect((await getSummary({ cycleId: target.id })).statusCode).toBe(401);
    expect((await open({ cycleId: target.id })).statusCode).toBe(401);
    expect(await cycleState(foreign.id)).toEqual({
      state: 'draft',
      events: [],
    });
  });
});

describe('POST /admin/cycles/:cycleId/open', () => {
  it('refuses an empty Draft with a localized EMPTY_CYCLE and writes nothing', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });

    const english = await open({ cycleId: target.id, locale: 'en' });
    const portuguese = await open({ cycleId: target.id, locale: 'pt-BR' });

    expect(english.statusCode).toBe(409);
    expect(english.json()).toEqual({
      error: 'EMPTY_CYCLE',
      message: m.error_empty_cycle({}, { locale: 'en' }),
    });
    expect(portuguese.json()).toEqual({
      error: 'EMPTY_CYCLE',
      message: m.error_empty_cycle({}, { locale: 'pt-BR' }),
    });
    expect(await cycleState(target.id)).toEqual({ state: 'draft', events: [] });
    expect(await queuedNotifications()).toEqual([]);
  });

  it('refuses legacy Events breaking the final-graph rules with INVALID_CYCLE_EVENTS, naming only those Events of this Cycle', async () => {
    const seed = await signIn();
    const churchId = seed.churchAId;
    const target = await seedCycle({ churchId });
    const other = await buildCycle({
      db,
      churchId,
      name: 'November',
      state: 'draft',
      startDate: parseCalendarDay({ value: '2026-11-01' }),
      endDate: parseCalendarDay({ value: '2026-11-07' }),
    });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);
    // Legacy rows the old separate writes could leave behind.
    const blockless = await buildEvent({
      db,
      churchId,
      cycleId: target.id,
      title: 'Blockless',
      status: 'draft',
      start: parseInstant({
        value: local({ day: '2026-10-15', time: '19:00' }),
      }),
      end: parseInstant({ value: local({ day: '2026-10-15', time: '21:00' }) }),
    });
    const overflowing = await buildEvent({
      db,
      churchId,
      cycleId: target.id,
      title: 'Overflowing',
      status: 'draft',
      start: parseInstant({
        value: local({ day: '2026-10-16', time: '19:00' }),
      }),
      end: parseInstant({ value: local({ day: '2026-10-16', time: '21:00' }) }),
    });
    await buildEventTimeBlock({
      db,
      churchId,
      eventId: overflowing.id,
      label: 'Too long',
      start: parseInstant({
        value: local({ day: '2026-10-16', time: '19:00' }),
      }),
      end: parseInstant({ value: local({ day: '2026-10-16', time: '23:00' }) }),
    });
    await buildEvent({
      db,
      churchId,
      cycleId: other.id,
      title: 'Elsewhere',
      status: 'draft',
      start: parseInstant({
        value: local({ day: '2026-11-02', time: '19:00' }),
      }),
      end: parseInstant({ value: local({ day: '2026-11-02', time: '21:00' }) }),
    });

    const response = await open({ cycleId: target.id, locale: 'pt-BR' });

    expect(response.statusCode).toBe(409);
    const body = response.json();
    expect(body).toMatchObject({
      error: 'INVALID_CYCLE_EVENTS',
      message: m.error_invalid_cycle_events({}, { locale: 'pt-BR' }),
    });
    expect(
      body.invalidEvents.map(
        ({ id, title }: { id: string; title: string }) => ({
          id,
          title,
        }),
      ),
    ).toEqual(
      expect.arrayContaining([
        { id: blockless.id, title: 'Blockless' },
        { id: overflowing.id, title: 'Overflowing' },
      ]),
    );
    expect(body.invalidEvents).toHaveLength(2);
    expect((await getSummary({ cycleId: target.id })).json()).toMatchObject({
      error: 'INVALID_CYCLE_EVENTS',
    });
    expect(await cycleState(target.id)).toEqual({
      state: 'draft',
      events: ['draft'],
    });
    expect(await staffingCounts()).toEqual({ inclusions: 0, shifts: 0 });
    expect(await queuedNotifications()).toEqual([]);
  });

  it('enqueues one N2 per User actively leading an active Ministry of this Church, listing their Ministries', async () => {
    const seed = await signIn();
    const churchId = seed.churchAId;
    const worship = await buildMinistry({ db, churchId, name: 'Worship' });
    const kids = await buildMinistry({ db, churchId, name: 'Kids' });
    const archived = await buildMinistry({ db, churchId, name: 'Archived' });
    await seedMember({
      churchId,
      userId: 'two-ministry-leader',
      ministryIds: [worship.id, kids.id],
    });
    await seedMember({
      churchId,
      userId: 'co-leader',
      ministryIds: [worship.id],
    });
    await seedMember({
      churchId,
      userId: 'inactive-leader',
      ministryIds: [kids.id],
      status: 'inactive',
    });
    await seedMember({
      churchId,
      userId: 'archived-leader',
      ministryIds: [archived.id],
    });
    await seedMember({
      churchId,
      userId: 'volunteer-only',
      ministryIds: [worship.id],
      ministryAccessLevel: 'volunteer',
    });
    await seedMember({
      churchId,
      userId: 'retired-leader',
      ministryIds: [worship.id],
      retired: true,
    });
    await seedMember({
      churchId: seed.churchBId,
      userId: 'other-church-leader',
      ministryIds: [seed.ministryBId],
    });
    await buildUser({
      db,
      id: 'admin-only',
      name: 'Admin only',
      email: 'admin-only@test.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: 'admin-only',
      accessLevel: 'admin',
    });
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, archived.id));
    const target = await seedCycle({ churchId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    const response = await open({ cycleId: target.id });

    expect(response.statusCode).toBe(204);
    expect(await cycleState(target.id)).toEqual({
      state: 'open',
      events: ['scheduled'],
    });
    // Nobody is pre-filled (one-off block), yet every leader is told.
    expect(await staffingCounts()).toEqual({ inclusions: 0, shifts: 0 });
    const data = (ministryIds: string[]) => ({
      cycleId: target.id,
      ministryIds: [...ministryIds].sort(),
      churchLogoUrl: null,
      churchAccent: null,
    });
    expect(await queuedNotifications()).toEqual([
      {
        userId: 'co-leader',
        kind: 'cycle_ready_to_prepare',
        data: data([worship.id]),
      },
      {
        userId: seed.adminUserId,
        kind: 'cycle_ready_to_prepare',
        data: data([seed.ministryAId]),
      },
      {
        userId: 'two-ministry-leader',
        kind: 'cycle_ready_to_prepare',
        data: data([worship.id, kids.id]),
      },
    ]);

    // Leadership gained after Open does not widen the captured recipients.
    await seedMember({
      churchId,
      userId: 'late-leader',
      ministryIds: [kids.id],
    });
    expect(await queuedNotifications()).toHaveLength(3);
  });

  it('still opens a Church with no eligible leader, queuing nothing and never falling back to admins', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, MinistryId.from(seed.ministryAId)));

    expect((await open({ cycleId: target.id })).statusCode).toBe(204);

    expect(await cycleState(target.id)).toEqual({
      state: 'open',
      events: ['scheduled'],
    });
    expect(await queuedNotifications()).toEqual([]);
  });

  it('rolls back the states, every staffing row and the outbox when the enqueue fails', async () => {
    const seed = await signIn();
    const churchId = seed.churchAId;
    // Deliberate dormant all_in fallback: it writes staffing rows without setup.
    await buildMinistry({
      db,
      churchId,
      name: 'All in',
      defaultDirection: 'all_in',
    });
    const target = await seedCycle({ churchId });
    await applySunday({ churchId, cycleId: target.id });
    // Fails after staffing rows were written and the state transitioned.
    vi.spyOn(ChurchNotifications.prototype, 'enqueue').mockRejectedValueOnce(
      new Error('outbox unavailable'),
    );

    expect((await open({ cycleId: target.id })).statusCode).toBe(500);

    expect(await cycleState(target.id)).toEqual({
      state: 'draft',
      events: ['draft'],
    });
    expect(await staffingCounts()).toEqual({ inclusions: 0, shifts: 0 });
    expect(await queuedNotifications()).toEqual([]);
    expect(await everOpened()).toBe(false);

    // Retrying the whole Open succeeds once the failure is gone.
    expect((await open({ cycleId: target.id })).statusCode).toBe(204);
    expect(await staffingCounts()).toEqual({ inclusions: 2, shifts: 2 });
    expect(await queuedNotifications()).toHaveLength(1);
    expect(await everOpened()).toBe(true);
  });

  it('records durable Open history that survives the Cycle becoming Past', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);
    expect(await everOpened()).toBe(false);

    expect((await open({ cycleId: target.id })).statusCode).toBe(204);
    expect(await everOpened()).toBe(true);

    setTestClock({ instant: parseInstant({ value: AFTER_CYCLE_END }) });
    await listCycles();

    expect((await cycleState(target.id)).state).toBe('past');
    expect(await everOpened()).toBe(true);
  });

  it('never records Open history for a draft that expires unopened', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    setTestClock({ instant: parseInstant({ value: AFTER_CYCLE_END }) });
    await listCycles();

    expect((await cycleState(target.id)).state).toBe('past');
    expect(await everOpened()).toBe(false);
  });

  it('serializes simultaneous Opens so the handoff and its N2 set happen once', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    const results = await Promise.all([
      open({ cycleId: target.id }),
      open({ cycleId: target.id }),
    ]);

    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([
      204, 409,
    ]);
    const refused = results.find(({ statusCode }) => statusCode === 409);
    expect(refused?.json()).toMatchObject({
      error: 'ILLEGAL_STATE_TRANSITION',
    });
    expect(await queuedNotifications()).toHaveLength(1);
  });

  it('orders a racing Event write with Open: the Event is opened with the Cycle or added to it as scheduled afterwards', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    const [created, opened] = await Promise.all([
      postEvening({ cycleId: target.id }),
      open({ cycleId: target.id }),
    ]);

    expect(opened.statusCode).toBe(204);
    expect(created.statusCode).toBe(201);
    const events = await db
      .select({ status: event.status })
      .from(event)
      .where(eq(event.cycleId, target.id));
    expect(events).toHaveLength(2);
    expect(new Set(events.map(({ status }) => status))).toEqual(
      new Set(['scheduled']),
    );
    // N10 add rows (if the Event landed after Open) are not N2 rows.
    expect(await queuedNotifications()).toHaveLength(1);
  });
});

describe('the addresses before the rename', () => {
  it('answers 404 at /send and /send-summary and changes nothing', async () => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId });
    expect((await postEvening({ cycleId: target.id })).statusCode).toBe(201);

    const [summary, opening] = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/api/v1/admin/cycles/${target.id}/send-summary`,
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/admin/cycles/${target.id}/send`,
      }),
    ]);

    expect([summary.statusCode, opening.statusCode]).toEqual([404, 404]);
    expect((await cycleState(target.id)).state).toBe('draft');
    expect(await queuedNotifications()).toEqual([]);
  });
});
