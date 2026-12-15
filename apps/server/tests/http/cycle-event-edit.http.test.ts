import {
  cycle,
  event,
  eventTimeBlock,
  eventTimeBlockMove,
  outboxMessage,
} from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  resetClock,
  setTestClock,
  toInstant,
} from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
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
import { AuthorityGuard } from '@/api/auth/authority-guard';
import { ChurchNotifications } from '@/application/church-notifications';
import { ChurchRecipients } from '@/application/church-recipients';
import { DbAuthorityManager } from '@/application/db-authority-manager';
import { DbCycleManager } from '@/application/db-cycle-manager';
import { DbEventTemplateManager } from '@/application/db-event-template-manager';
import { DbPlanningEventManager } from '@/application/db-planning-event-manager';
import { UsualSetupStaffingSeeder } from '@/application/usual-setup-staffing-seeder';
import {
  ChurchId,
  MinistryId,
  UserId,
  VolunteerId,
} from '@/domain/branded-ids';
import { ProfileSeeder } from '@/domain/services/church-identity/profile-seeder';
import { CycleEventGenerator } from '@/domain/services/planning/cycle-event-generator';
import { DrizzleActuallyServesRepository } from '@/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleMinistryRepository } from '@/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryParticipationRepository } from '@/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleOutboxRepository } from '@/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzlePlanningEventRepository } from '@/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleShiftRepository } from '@/infrastructure/repositories/drizzle-shift.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories/drizzle-unit-of-work';
import { DrizzleUsualSetupRepository } from '@/infrastructure/repositories/drizzle-usual-setup.repository';
import { DrizzleVolunteerRepository } from '@/infrastructure/repositories/drizzle-volunteer.repository';
import { createFastify } from '@/main/fastify/setup';
import type { FastifyTypedInstance } from '@/main/fastify/types';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  type SeededCycleLifecycle,
} from '@/seeds/builders/scheduling';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { insertChurchAddress } from '@/tests/test-support/church-address';
import { ChurchAdminControllers } from '@/tests/test-support/church-admin-controllers';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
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
const CYCLE_START = '2026-10-12';
const CYCLE_END = '2026-10-25';

let app: FastifyTypedInstance;

beforeAll(async () => {
  const churchRepository = new DrizzleChurchRepository({ db });
  const cycleRepository = new DrizzleCycleRepository({ db });
  const eventRepository = new DrizzlePlanningEventRepository({ db });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  const templateRepository = new DrizzleEventTemplateRepository({ db });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Real managers, repositories, PostgreSQL and AuthorityService decision;
  // only the session, the Active Church selection and the actor are seams.
  const controller = new ChurchAdminControllers({
    sessionGateway: testSessionGateway(),
    cycleManager: new DbCycleManager({
      cycleRepository,
      eventRepository,
      churchRepository,
      unitOfWork,
      participationRepository,
      staffingSeeder: new UsualSetupStaffingSeeder({
        profileSeeder: new ProfileSeeder(),
        participationRepository,
        actuallyServesRepository: new DrizzleActuallyServesRepository({ db }),
        shiftRepository: new DrizzleShiftRepository({ db }),
        usualSetupRepository: new DrizzleUsualSetupRepository({ db }),
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [],
        }),
        ministrySchedulingSettingsRepository:
          new DrizzleMinistrySchedulingSettingsRepository({
            db,
          }),
      }),
      volunteerRepository: new DrizzleVolunteerRepository({ db }),
      notifications: new ChurchNotifications({
        churchIdentity: nullChurchIdentity,
        outboxRepository: new DrizzleOutboxRepository({ db }),
      }),
    }),
    planningEventManager: new DbPlanningEventManager({
      cycleEventGenerator: new CycleEventGenerator(),
      cycleRepository,
      eventRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
      templateRepository,
      churchRepository,
      unitOfWork,
      eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db }),
      assignmentLifecycle: buildDrizzleAssignmentLifecycle({ db })
        .assignmentLifecycle,
      recipients: new ChurchRecipients({
        churchRepository,
        volunteerRepository: new DrizzleVolunteerRepository({ db }),
      }),
      notifications: new ChurchNotifications({
        churchIdentity: nullChurchIdentity,
        outboxRepository: new DrizzleOutboxRepository({ db }),
      }),
    }),
    eventTemplateManager: new DbEventTemplateManager({
      templateRepository,
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
      unitOfWork,
    }),
    activeChurchResolver: activeChurchResolver as never,
    usualSetupManager: {} as never,
    setupProgressManager: {} as never,
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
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

type Persona = 'admin' | 'member' | 'leader';

interface SignInInput {
  persona?: Persona;
}

/** A signed-in actor of Church A; the ChurchAdmin has no Volunteer profile. */
async function signIn({ persona = 'admin' }: SignInInput = {}) {
  const seed = await seedSchedulingPhase3Base();
  const churchId = ChurchId.from(seed.churchAId);
  const isLeader = persona === 'leader';
  mockGetSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: seed.churchAId,
    volunteerId: null,
    autoSelected: false,
  });
  actorRepository.resolveActor.mockResolvedValue({
    userId: UserId.from(seed.adminUserId),
    activeChurchId: churchId,
    volunteerId: isLeader ? VolunteerId.from(seed.adminVolunteerId) : null,
    churchMembership: {
      churchId,
      accessLevel: persona === 'admin' ? 'admin' : 'member',
    },
    ministryMemberships: isLeader
      ? [
          {
            churchId,
            ministryId: MinistryId.from(seed.ministryAId),
            accessLevel: 'leader',
            qualifiedRoleIds: [],
          },
        ]
      : [],
  });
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

interface PatchEventInput {
  cycleId: string;
  eventId: string;
  payload: unknown;
}

function patchEvent({ cycleId, eventId, payload }: PatchEventInput) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/cycles/${cycleId}/events/${eventId}`,
    payload: payload as never,
  });
}

/** Sunday 2026-10-18 in São Paulo. */
const at = (time: string) => local({ day: '2026-10-18', time });

interface SeedGeneratedEventInput {
  churchId: string;
  cycleId: string;
}

/**
 * A Draft Event generated from the Sunday template, with its stored
 * description and two sourced blocks: Welcome 09–10 and Service 10–12.
 */
async function seedGeneratedEvent({
  churchId,
  cycleId,
}: SeedGeneratedEventInput) {
  const template = await buildEventTemplate({
    db,
    churchId,
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        label: 'Welcome',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '10:00' }),
      },
      {
        label: 'Service',
        startTime: parseTimeOfDay({ value: '10:00' }),
        endTime: parseTimeOfDay({ value: '12:00' }),
      },
    ],
  });
  const [welcomeSource, serviceSource] = template.blocks;
  if (!welcomeSource || !serviceSource) throw new Error('template blocks');
  const row = await buildEvent({
    db,
    churchId,
    cycleId,
    title: 'Sunday',
    start: parseInstant({ value: at('09:00') }),
    end: parseInstant({ value: at('12:00') }),
    status: 'draft',
    sourceTemplateId: template.template.id,
  });
  await db
    .update(event)
    .set({ description: 'Stored description', location: 'Main hall' })
    .where(eq(event.id, row.id));
  const welcome = await buildEventTimeBlock({
    db,
    churchId,
    eventId: row.id,
    start: parseInstant({ value: at('09:00') }),
    end: parseInstant({ value: at('10:00') }),
    label: 'Welcome',
    sourceTemplateTimeBlockId: welcomeSource.id,
  });
  const service = await buildEventTimeBlock({
    db,
    churchId,
    eventId: row.id,
    start: parseInstant({ value: at('10:00') }),
    end: parseInstant({ value: at('12:00') }),
    label: 'Service',
    sourceTemplateTimeBlockId: serviceSource.id,
  });
  return {
    eventId: row.id,
    templateId: template.template.id,
    welcome,
    service,
    welcomeSourceId: welcomeSource.id,
    serviceSourceId: serviceSource.id,
  };
}

type Fixture = Awaited<ReturnType<typeof seedGeneratedEvent>>;

/** The unchanged desired graph of the seeded Event. */
function currentGraph(fixture: Fixture) {
  return {
    title: 'Sunday',
    location: 'Main hall',
    start: at('09:00'),
    end: at('12:00'),
    eventTimeBlocks: [
      {
        id: fixture.welcome.id,
        label: 'Welcome',
        startTime: at('09:00'),
        endTime: at('10:00'),
      },
      {
        id: fixture.service.id,
        label: 'Service',
        startTime: at('10:00'),
        endTime: at('12:00'),
      },
    ],
  };
}

/** Every stored Event and block row, ordered, for unchanged-graph checks. */
async function storedGraph() {
  const events = await db.select().from(event).orderBy(asc(event.id));
  const blocks = await db
    .select()
    .from(eventTimeBlock)
    .orderBy(asc(eventTimeBlock.id));
  return { events, blocks };
}

async function setUp() {
  const seed = await signIn();
  const target = await seedCycle({ churchId: seed.churchAId });
  const fixture = await seedGeneratedEvent({
    churchId: seed.churchAId,
    cycleId: target.id,
  });
  return { seed, cycleId: target.id, fixture };
}

describe('PATCH /admin/cycles/:cycleId/events/:eventId', () => {
  it('updates retained blocks in place, creates absent ids, deletes omitted ones and keeps identities', async () => {
    const { cycleId, fixture } = await setUp();

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday gathering',
        start: at('08:00'),
        end: at('13:00'),
        eventTimeBlocks: [
          {
            id: fixture.welcome.id,
            label: 'Arrival',
            startTime: at('08:00'),
            endTime: at('09:30'),
          },
          { label: 'Lunch', startTime: at('12:00'), endTime: at('13:00') },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.event).toMatchObject({
      id: fixture.eventId,
      title: 'Sunday gathering',
      start: '2026-10-18T11:00:00.000Z',
      end: '2026-10-18T16:00:00.000Z',
      status: 'draft',
      sourceTemplateId: fixture.templateId,
    });
    expect(body.event.location).toBeUndefined();
    expect(body.eventTimeBlocks).toEqual([
      expect.objectContaining({
        id: fixture.welcome.id,
        label: 'Arrival',
        startTime: '2026-10-18T11:00:00.000Z',
        endTime: '2026-10-18T12:30:00.000Z',
      }),
      expect.objectContaining({
        label: 'Lunch',
        startTime: '2026-10-18T15:00:00.000Z',
        endTime: '2026-10-18T16:00:00.000Z',
      }),
    ]);

    const [storedEvent] = await db
      .select()
      .from(event)
      .where(eq(event.id, fixture.eventId));
    expect(storedEvent).toMatchObject({
      description: 'Stored description',
      location: null,
      sourceTemplateId: fixture.templateId,
    });
    const blocks = await db
      .select()
      .from(eventTimeBlock)
      .where(eq(eventTimeBlock.eventId, fixture.eventId))
      .orderBy(asc(eventTimeBlock.startTime));
    expect(
      blocks.map(({ id, label, sourceTemplateTimeBlockId }) => ({
        id,
        label,
        sourceTemplateTimeBlockId,
      })),
    ).toEqual([
      {
        id: fixture.welcome.id,
        label: 'Arrival',
        sourceTemplateTimeBlockId: fixture.welcomeSourceId,
      },
      {
        id: body.eventTimeBlocks[1].id,
        label: 'Lunch',
        sourceTemplateTimeBlockId: null,
      },
    ]);
  });

  it('saves submitted absolute bounds exactly, without the legacy Event-start delta', async () => {
    const { cycleId, fixture } = await setUp();
    const graph = currentGraph(fixture);

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      // The Event starts an hour earlier; the blocks keep their own times.
      payload: { ...graph, start: at('08:00') },
    });

    expect(response.statusCode).toBe(200);
    const blocks = await db
      .select()
      .from(eventTimeBlock)
      .where(eq(eventTimeBlock.eventId, fixture.eventId))
      .orderBy(asc(eventTimeBlock.startTime));
    expect(
      blocks.map(({ startTime, endTime }) => [
        startTime.toISOString(),
        endTime.toISOString(),
      ]),
    ).toEqual([
      ['2026-10-18T12:00:00.000Z', '2026-10-18T13:00:00.000Z'],
      ['2026-10-18T13:00:00.000Z', '2026-10-18T15:00:00.000Z'],
    ]);
  });

  it('records no move when a block is rescheduled in a draft Cycle', async () => {
    const { cycleId, fixture } = await setUp();
    const graph = currentGraph(fixture);
    const [welcome, service] = graph.eventTimeBlocks;

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        ...graph,
        start: at('08:00'),
        eventTimeBlocks: [
          { ...welcome, startTime: at('08:00'), endTime: at('09:00') },
          service,
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(await db.select().from(eventTimeBlockMove)).toEqual([]);
  });

  it('refuses a shrink that leaves a retained block outside and keeps the original graph', async () => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: { ...currentGraph(fixture), end: at('11:00') },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason: 'EVENT_TIME_BLOCK_OUT_OF_BOUNDS',
      field: 'eventTimeBlocks.1',
    });
    expect(await storedGraph()).toEqual(before);
  });

  it('saves a shrink once every final block fits', async () => {
    const { cycleId, fixture } = await setUp();
    const graph = currentGraph(fixture);

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        ...graph,
        end: at('11:00'),
        eventTimeBlocks: [
          graph.eventTimeBlocks[0],
          { ...graph.eventTimeBlocks[1], endTime: at('11:00') },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().eventTimeBlocks[1]).toMatchObject({
      id: fixture.service.id,
      endTime: '2026-10-18T14:00:00.000Z',
    });
  });

  it.each([
    {
      name: 'a repeated block id',
      change: (fixture: Fixture) => ({
        eventTimeBlocks: [
          currentGraph(fixture).eventTimeBlocks[0],
          {
            ...currentGraph(fixture).eventTimeBlocks[1],
            id: fixture.welcome.id,
          },
        ],
      }),
      reason: 'DUPLICATE_EVENT_TIME_BLOCK_ID',
      field: 'eventTimeBlocks.1.id',
    },
    {
      name: 'labels equal ignoring case',
      change: (fixture: Fixture) => ({
        eventTimeBlocks: [
          currentGraph(fixture).eventTimeBlocks[0],
          { ...currentGraph(fixture).eventTimeBlocks[1], label: 'WELCOME' },
        ],
      }),
      reason: 'DUPLICATE_EVENT_TIME_BLOCK_LABEL',
      field: 'eventTimeBlocks.1.label',
    },
    {
      name: 'an Event ending at its start',
      change: () => ({ end: at('09:00') }),
      reason: 'INVALID_EVENT_BOUNDS',
      field: 'end',
    },
  ])('refuses $name with a field-aware 422 and writes nothing', async ({
    change,
    reason,
    field,
  }) => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: { ...currentGraph(fixture), ...change(fixture) },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason,
      field,
    });
    expect(await storedGraph()).toEqual(before);
  });

  it('refuses an empty final collection with LAST_REMAINING_EVENT_TIME_BLOCK', async () => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: { ...currentGraph(fixture), eventTimeBlocks: [] },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('LAST_REMAINING_EVENT_TIME_BLOCK');
    expect(await storedGraph()).toEqual(before);
  });

  it('refuses a Church-local start outside the Cycle with EVENT_OUTSIDE_CYCLE', async () => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();
    const graph = currentGraph(fixture);
    // The day before the Cycle; the blocks stay contained.
    const outside = local({ day: '2026-10-11', time: '09:00' });

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: { ...graph, start: outside },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('EVENT_OUTSIDE_CYCLE');
    expect(await storedGraph()).toEqual(before);
  });

  it('returns 404 for a block of another Event or Church and writes nothing', async () => {
    const { seed, cycleId, fixture } = await setUp();
    const sibling = await buildEvent({
      db,
      churchId: seed.churchAId,
      cycleId,
      title: 'Sibling',
      start: parseInstant({ value: at('14:00') }),
      end: parseInstant({ value: at('15:00') }),
      status: 'draft',
    });
    const siblingBlock = await buildEventTimeBlock({
      db,
      churchId: seed.churchAId,
      eventId: sibling.id,
      start: parseInstant({ value: at('14:00') }),
      end: parseInstant({ value: at('15:00') }),
      label: 'Sibling',
    });
    const foreignCycle = await seedCycle({ churchId: seed.churchBId });
    const foreign = await seedGeneratedEvent({
      churchId: seed.churchBId,
      cycleId: foreignCycle.id,
    });
    const before = await storedGraph();

    const responses = await Promise.all(
      [siblingBlock.id, foreign.welcome.id].map((id) =>
        patchEvent({
          cycleId,
          eventId: fixture.eventId,
          payload: {
            ...currentGraph(fixture),
            eventTimeBlocks: [
              currentGraph(fixture).eventTimeBlocks[0],
              {
                id,
                label: 'Moved',
                startTime: at('10:00'),
                endTime: at('11:00'),
              },
            ],
          },
        }),
      ),
    );

    expect(responses.map(({ statusCode }) => statusCode)).toEqual([404, 404]);
    expect(await storedGraph()).toEqual(before);
  });

  it('leaves the original graph when a block write fails', async () => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();
    vi.spyOn(
      DrizzlePlanningEventRepository.prototype,
      'createEventTimeBlock',
    ).mockRejectedValue(new Error('block insert failed'));

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        ...currentGraph(fixture),
        title: 'Renamed',
        eventTimeBlocks: [
          { ...currentGraph(fixture).eventTimeBlocks[0], label: 'Arrival' },
          { label: 'Extra', startTime: at('11:00'), endTime: at('12:00') },
        ],
      },
    });

    expect(response.statusCode).toBe(500);
    expect(await storedGraph()).toEqual(before);
  });

  it.each([
    'sent',
    'past-from-sent',
  ] as const)('refuses a Draft Event in a %s Cycle with ILLEGAL_STATE_TRANSITION', async (state) => {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId, state });
    // A Sent Cycle's reopened Event is draft again: still no back door.
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });
    const before = await storedGraph();

    const response = await patchEvent({
      cycleId: target.id,
      eventId: fixture.eventId,
      payload: { ...currentGraph(fixture), title: 'Renamed' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('ILLEGAL_STATE_TRANSITION');
    expect(await storedGraph()).toEqual(before);
  });

  it('keeps refusing a standalone delete of the last Time block', async () => {
    const { cycleId, fixture } = await setUp();
    const deleteBlock = (blockId: string) =>
      app.inject({
        method: 'DELETE',
        url: `/api/v1/admin/cycles/${cycleId}/events/${fixture.eventId}/event-time-blocks/${blockId}`,
      });

    expect((await deleteBlock(fixture.service.id)).statusCode).toBe(204);
    const last = await deleteBlock(fixture.welcome.id);

    expect(last.statusCode).toBe(409);
    expect(last.json().error).toBe('LAST_REMAINING_EVENT_TIME_BLOCK');
  });
});

describe('Público and place on an edited Event', () => {
  function withPublic({
    fixture,
    isPublic,
    place,
  }: {
    fixture: Fixture;
    isPublic: boolean;
    place?: string;
  }) {
    const graph = currentGraph(fixture);
    const [welcome, service] = graph.eventTimeBlocks;
    return {
      ...graph,
      eventTimeBlocks: [{ ...welcome, isPublic, place }, service],
    };
  }

  async function storedPublic(id: string) {
    const [row] = await db
      .select()
      .from(eventTimeBlock)
      .where(eq(eventTimeBlock.id, id));
    return { isPublic: row?.isPublic, place: row?.place };
  }

  async function storedPlace(id: string) {
    const [row] = await db
      .select()
      .from(eventTimeBlock)
      .where(eq(eventTimeBlock.id, id));
    return { place: row?.place, placeAddressId: row?.placeAddressId };
  }

  it('sets, keeps and clears Público and place in a draft Cycle', async () => {
    const { cycleId, fixture } = await setUp();

    const set = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPublic({ fixture, isPublic: true, place: 'Annex' }),
    });
    expect(set.statusCode).toBe(200);
    expect(await storedPublic(fixture.welcome.id)).toEqual({
      isPublic: true,
      place: 'Annex',
    });

    // Fields absent from the request keep the stored values.
    const kept = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: currentGraph(fixture),
    });
    expect(kept.statusCode).toBe(200);
    expect(await storedPublic(fixture.welcome.id)).toEqual({
      isPublic: true,
      place: 'Annex',
    });

    const cleared = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPublic({ fixture, isPublic: false, place: '' }),
    });
    expect(cleared.statusCode).toBe(200);
    expect(await storedPublic(fixture.welcome.id)).toEqual({
      isPublic: false,
      place: null,
    });
  });

  it("switches the place between a Church Address and free text, refusing another Church's address", async () => {
    const { seed, cycleId, fixture } = await setUp();
    const addressId = await insertChurchAddress({
      db,
      churchId: seed.churchAId,
    });
    const foreign = await insertChurchAddress({
      db,
      churchId: seed.churchBId,
    });
    const graph = currentGraph(fixture);
    const [welcome, service] = graph.eventTimeBlocks;
    const withPlace = (place: object) => ({
      ...graph,
      eventTimeBlocks: [{ ...welcome, ...place }, service],
    });

    const toAddress = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPlace({ placeAddressId: addressId }),
    });
    expect(toAddress.statusCode).toBe(200);
    expect(await storedPlace(fixture.welcome.id)).toEqual({
      place: null,
      placeAddressId: addressId,
    });

    // Absent place fields keep the stored address.
    await patchEvent({ cycleId, eventId: fixture.eventId, payload: graph });
    expect(await storedPlace(fixture.welcome.id)).toEqual({
      place: null,
      placeAddressId: addressId,
    });

    const refused = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPlace({ placeAddressId: foreign }),
    });
    expect(refused.statusCode).toBe(422);
    expect(refused.json().reason).toBe('PLACE_ADDRESS_NOT_FOUND');

    const toText = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPlace({ place: 'Annex' }),
    });
    expect(toText.statusCode).toBe(200);
    expect(await storedPlace(fixture.welcome.id)).toEqual({
      place: 'Annex',
      placeAddressId: null,
    });
  });

  it('refuses changing Público of a block that has started with PUBLIC_INFO_LOCKED', async () => {
    const { cycleId, fixture } = await setUp();
    setTestClock({ instant: parseInstant({ value: at('09:30') }) });

    const response = await patchEvent({
      cycleId,
      eventId: fixture.eventId,
      payload: withPublic({ fixture, isPublic: true }),
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('PUBLIC_INFO_LOCKED');
    expect(await storedPublic(fixture.welcome.id)).toEqual({
      isPublic: false,
      place: null,
    });
  });

  it('refuses a Ministry leader sending the fields', async () => {
    const seed = await signIn({ persona: 'leader' });
    const target = await seedCycle({ churchId: seed.churchAId });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });

    const response = await patchEvent({
      cycleId: target.id,
      eventId: fixture.eventId,
      payload: withPublic({ fixture, isPublic: true }),
    });

    expect(response.statusCode).toBe(403);
    expect(await storedPublic(fixture.welcome.id)).toEqual({
      isPublic: false,
      place: null,
    });
  });
});

describe('Público and place on a Sent Event', () => {
  async function seedSent() {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId, state: 'sent' });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });
    await db
      .update(event)
      .set({ status: 'scheduled' })
      .where(eq(event.id, fixture.eventId));
    return { cycleId: target.id, fixture };
  }

  function patchDetails({ cycleId, eventId, payload }: PatchEventInput) {
    return app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/cycles/${cycleId}/events/${eventId}/details`,
      payload: payload as never,
    });
  }

  it('changes Público and place of a block that has not started, leaving the others', async () => {
    const { cycleId, fixture } = await seedSent();

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        location: 'Main hall',
        eventTimeBlocks: [
          { id: fixture.welcome.id, isPublic: true, place: 'Annex' },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    const blocks = response.json().eventTimeBlocks;
    expect(blocks).toContainEqual(
      expect.objectContaining({
        id: fixture.welcome.id,
        isPublic: true,
        place: 'Annex',
      }),
    );
    expect(blocks).toContainEqual(
      expect.objectContaining({
        id: fixture.service.id,
        isPublic: false,
        place: null,
      }),
    );
  });

  it('sets a Church Address as the place of a block that has not started, and refuses it on a started one', async () => {
    const { cycleId, fixture } = await seedSent();
    const [row] = await db
      .select({ churchId: eventTimeBlock.churchId })
      .from(eventTimeBlock)
      .where(eq(eventTimeBlock.id, fixture.welcome.id));
    const addressId = await insertChurchAddress({
      db,
      churchId: row?.churchId ?? '',
    });

    const set = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        eventTimeBlocks: [
          { id: fixture.welcome.id, isPublic: true, placeAddressId: addressId },
        ],
      },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().eventTimeBlocks).toContainEqual(
      expect.objectContaining({
        id: fixture.welcome.id,
        place: null,
        placeAddressId: addressId,
      }),
    );

    setTestClock({ instant: parseInstant({ value: at('09:30') }) });
    const locked = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        eventTimeBlocks: [
          { id: fixture.welcome.id, isPublic: true, place: 'Annex' },
        ],
      },
    });
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error).toBe('PUBLIC_INFO_LOCKED');
  });

  it('refuses a change to a started block but accepts it unchanged', async () => {
    const { cycleId, fixture } = await seedSent();
    setTestClock({ instant: parseInstant({ value: at('09:30') }) });

    const changed = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        eventTimeBlocks: [
          { id: fixture.welcome.id, isPublic: true, place: 'Annex' },
        ],
      },
    });
    expect(changed.statusCode).toBe(409);
    expect(changed.json().error).toBe('PUBLIC_INFO_LOCKED');

    const unchanged = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        eventTimeBlocks: [{ id: fixture.welcome.id, isPublic: false }],
      },
    });
    expect(unchanged.statusCode).toBe(200);
  });

  it('404s a block of another Event', async () => {
    const { cycleId, fixture } = await seedSent();

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: {
        title: 'Sunday',
        eventTimeBlocks: [
          { id: '00000000-0000-4000-8000-000000000000', isPublic: true },
        ],
      },
    });

    expect(response.statusCode).toBe(404);
  });
});

describe('Single EventTimeBlock create and update', () => {
  interface BlockBody {
    label?: string;
    startTime?: string;
    endTime?: string;
  }

  interface PostBlockInput {
    cycleId: string;
    fixture: Fixture;
    payload: BlockBody;
  }

  function postBlock({ cycleId, fixture, payload }: PostBlockInput) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/admin/cycles/${cycleId}/events/${fixture.eventId}/event-time-blocks`,
      payload: payload as never,
    });
  }

  interface PatchBlockInput extends PostBlockInput {
    blockId: string;
  }

  function patchBlock({ cycleId, fixture, blockId, payload }: PatchBlockInput) {
    return app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/cycles/${cycleId}/events/${fixture.eventId}/event-time-blocks/${blockId}`,
      payload: payload as never,
    });
  }

  // The seeded Event runs 09–12 with Welcome 09–10 and Service 10–12; a
  // created block joins the final graph after them.
  it.each([
    {
      name: 'outside the Event bounds',
      payload: { label: 'Late', startTime: '11:00', endTime: '13:00' },
      reason: 'EVENT_TIME_BLOCK_OUT_OF_BOUNDS',
      field: 'eventTimeBlocks.2',
    },
    {
      name: 'with a blank label',
      payload: { label: '  ', startTime: '10:00', endTime: '11:00' },
      reason: 'EVENT_TIME_BLOCK_LABEL_REQUIRED',
      field: 'eventTimeBlocks.2.label',
    },
    {
      name: 'without a label',
      payload: { startTime: '10:00', endTime: '11:00' },
      reason: 'EVENT_TIME_BLOCK_LABEL_REQUIRED',
      field: 'eventTimeBlocks.2.label',
    },
    {
      name: 'with a label another block holds',
      payload: { label: ' welcome ', startTime: '10:00', endTime: '11:00' },
      reason: 'DUPLICATE_EVENT_TIME_BLOCK_LABEL',
      field: 'eventTimeBlocks.2.label',
    },
    {
      name: 'ending before it starts',
      payload: { label: 'Late', startTime: '11:00', endTime: '10:00' },
      reason: 'INVALID_EVENT_BOUNDS',
      field: 'eventTimeBlocks.2.endTime',
    },
  ])('refuses creating a block $name with $reason and writes nothing', async ({
    payload,
    reason,
    field,
  }) => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();

    const response = await postBlock({
      cycleId,
      fixture,
      payload: {
        ...payload,
        startTime: at(payload.startTime),
        endTime: at(payload.endTime),
      },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason,
      field,
    });
    expect(await storedGraph()).toEqual(before);
  });

  it('creates a contained, uniquely labelled block', async () => {
    const { cycleId, fixture } = await setUp();

    const response = await postBlock({
      cycleId,
      fixture,
      payload: {
        label: 'Closing',
        startTime: at('11:00'),
        endTime: at('12:00'),
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      eventId: fixture.eventId,
      label: 'Closing',
      startTime: at('11:00'),
      endTime: at('12:00'),
    });
  });

  it.each([
    {
      name: 'only a start past its stored end',
      payload: { startTime: '10:30' },
      reason: 'INVALID_EVENT_BOUNDS',
      field: 'eventTimeBlocks.0.endTime',
    },
    {
      name: 'an end outside the Event bounds',
      payload: { endTime: '12:30' },
      reason: 'EVENT_TIME_BLOCK_OUT_OF_BOUNDS',
      field: 'eventTimeBlocks.0',
    },
    {
      name: 'a blank label',
      payload: { label: '' },
      reason: 'EVENT_TIME_BLOCK_LABEL_REQUIRED',
      field: 'eventTimeBlocks.0.label',
    },
    {
      name: 'a label another block holds',
      payload: { label: 'SERVICE' },
      reason: 'DUPLICATE_EVENT_TIME_BLOCK_LABEL',
      field: 'eventTimeBlocks.1.label',
    },
  ])('refuses an update with $name with $reason and writes nothing', async ({
    payload,
    reason,
    field,
  }) => {
    const { cycleId, fixture } = await setUp();
    const before = await storedGraph();
    const { startTime, endTime, label } = payload as BlockBody;

    const response = await patchBlock({
      cycleId,
      fixture,
      blockId: fixture.welcome.id,
      payload: {
        label,
        startTime: startTime && at(startTime),
        endTime: endTime && at(endTime),
      },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason,
      field,
    });
    expect(await storedGraph()).toEqual(before);
  });

  it('updates a block that stays contained and uniquely labelled', async () => {
    const { cycleId, fixture } = await setUp();

    const response = await patchBlock({
      cycleId,
      fixture,
      blockId: fixture.welcome.id,
      payload: { label: 'Arrival', startTime: at('09:30') },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: fixture.welcome.id,
      label: 'Arrival',
      startTime: at('09:30'),
      endTime: at('10:00'),
    });
  });

  it('rolls the Past flip back with the refused write once the Cycle has ended', async () => {
    const { cycleId, fixture } = await setUp();
    // Noon of 2026-10-26 in São Paulo, the day after the Cycle's last day.
    setTestClock({
      instant: parseInstant({ value: '2026-10-26T15:00:00.000Z' }),
    });

    const response = await postBlock({
      cycleId,
      fixture,
      payload: {
        label: 'Closing',
        startTime: at('11:00'),
        endTime: at('12:00'),
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('ILLEGAL_STATE_TRANSITION');
    const [stored] = await db
      .select({ state: cycle.state })
      .from(cycle)
      .where(eq(cycle.id, cycleId));
    expect(stored).toEqual({ state: 'draft' });
  });
});

describe('Edit Event access', () => {
  it('returns 401 signed out', async () => {
    const seed = await seedSchedulingPhase3Base();
    const target = await seedCycle({ churchId: seed.churchAId });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });
    mockGetSession.mockResolvedValue(null as never);

    const response = await patchEvent({
      cycleId: target.id,
      eventId: fixture.eventId,
      payload: currentGraph(fixture),
    });

    expect(response.statusCode).toBe(401);
  });

  it('returns 403 to a member without the ChurchAdmin capability', async () => {
    const seed = await signIn({ persona: 'member' });
    const target = await seedCycle({ churchId: seed.churchAId });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });

    const response = await patchEvent({
      cycleId: target.id,
      eventId: fixture.eventId,
      payload: currentGraph(fixture),
    });

    expect(response.statusCode).toBe(403);
  });

  it('returns the same 404 for an Event of another Cycle or Church', async () => {
    const { seed, fixture } = await setUp();
    const otherCycle = await buildCycle({
      db,
      churchId: seed.churchAId,
      name: 'November',
      state: 'draft',
      startDate: parseCalendarDay({ value: '2026-11-01' }),
      endDate: parseCalendarDay({ value: '2026-11-14' }),
    });
    const foreignCycle = await seedCycle({ churchId: seed.churchBId });
    const foreign = await seedGeneratedEvent({
      churchId: seed.churchBId,
      cycleId: foreignCycle.id,
    });
    const before = await storedGraph();

    const wrongCycle = await patchEvent({
      cycleId: otherCycle.id,
      eventId: fixture.eventId,
      payload: currentGraph(fixture),
    });
    const otherChurch = await patchEvent({
      cycleId: foreignCycle.id,
      eventId: foreign.eventId,
      payload: currentGraph(foreign),
    });

    expect(wrongCycle.statusCode).toBe(404);
    expect(otherChurch.statusCode).toBe(404);
    expect(await storedGraph()).toEqual(before);
  });
});

describe('Edit Sent Event details', () => {
  function patchDetails({ cycleId, eventId, payload }: PatchEventInput) {
    return app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/cycles/${cycleId}/events/${eventId}/details`,
      payload: payload as never,
    });
  }

  async function seedEventIn(state: SeededCycleLifecycle) {
    const seed = await signIn();
    const target = await seedCycle({ churchId: seed.churchAId, state });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId: target.id,
    });
    await db
      .update(event)
      .set({ status: 'scheduled' })
      .where(eq(event.id, fixture.eventId));
    return { cycleId: target.id, fixture };
  }

  it('changes only title and location, silently', async () => {
    const { cycleId, fixture } = await seedEventIn('sent');
    const before = await storedGraph();

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: { title: ' Renamed ', location: 'Annex' },
    });

    expect(response.statusCode).toBe(200);
    const after = await storedGraph();
    expect(after.blocks).toEqual(before.blocks);
    expect(after.events[0]).toMatchObject({
      title: 'Renamed',
      location: 'Annex',
      start: before.events[0]?.start,
      end: before.events[0]?.end,
      status: 'scheduled',
      description: 'Stored description',
    });
    expect(await db.select().from(outboxMessage)).toEqual([]);
  });

  it('clears the location when omitted, even once the Event has started', async () => {
    const { cycleId, fixture } = await seedEventIn('sent');
    setTestClock({ instant: parseInstant({ value: at('10:30') }) });

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: { title: 'Sunday' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().event.location).toBeUndefined();
  });

  it('refuses an Event cancelled meanwhile with EVENT_CANCELLED and writes nothing', async () => {
    const { cycleId, fixture } = await seedEventIn('sent');
    await db
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.id, fixture.eventId));
    const before = await storedGraph();

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: { title: 'Renamed' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('EVENT_CANCELLED');
    expect(await storedGraph()).toEqual(before);
  });

  it('rejects a blank title', async () => {
    const { cycleId, fixture } = await seedEventIn('sent');

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: { title: '  ' },
    });

    expect(response.statusCode).toBe(422);
  });

  it.each([
    'past-from-sent',
    'draft',
  ] as const)('refuses a %s Cycle with ILLEGAL_STATE_TRANSITION', async (state) => {
    const { cycleId, fixture } = await seedEventIn(state);
    const before = await storedGraph();

    const response = await patchDetails({
      cycleId,
      eventId: fixture.eventId,
      payload: { title: 'Renamed' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('ILLEGAL_STATE_TRANSITION');
    expect(await storedGraph()).toEqual(before);
  });

  it('404s an Event of another Church', async () => {
    const seed = await signIn();
    const foreignCycle = await seedCycle({
      churchId: seed.churchBId,
      state: 'sent',
    });
    const foreign = await seedGeneratedEvent({
      churchId: seed.churchBId,
      cycleId: foreignCycle.id,
    });

    const response = await patchDetails({
      cycleId: foreignCycle.id,
      eventId: foreign.eventId,
      payload: { title: 'Renamed' },
    });

    expect(response.statusCode).toBe(404);
  });
});

describe('Edited Event location trim', () => {
  const blocks = (fixture: Fixture) => [
    {
      id: fixture.welcome.id,
      label: 'Welcome',
      startTime: at('09:00'),
      endTime: at('10:00'),
    },
  ];

  it('trims a padded location and drops a blank one on a Draft edit', async () => {
    const { cycleId, fixture } = await setUp();
    const edit = (location: string) =>
      patchEvent({
        cycleId,
        eventId: fixture.eventId,
        payload: {
          title: 'Sunday',
          location,
          start: at('09:00'),
          end: at('10:00'),
          eventTimeBlocks: blocks(fixture),
        },
      });

    const padded = await edit('  Annex  ');
    expect(padded.statusCode).toBe(200);
    expect(padded.json().event.location).toBe('Annex');

    const blank = await edit('   ');
    expect(blank.statusCode).toBe(200);
    expect(blank.json().event.location).toBeUndefined();
    const [stored] = await db
      .select()
      .from(event)
      .where(eq(event.id, fixture.eventId));
    expect(stored?.location).toBeNull();
  });

  it('trims a padded location and drops a blank one on a Sent details edit', async () => {
    const seed = await signIn();
    const { id: cycleId } = await seedCycle({
      churchId: seed.churchAId,
      state: 'sent',
    });
    const fixture = await seedGeneratedEvent({
      churchId: seed.churchAId,
      cycleId,
    });
    await db
      .update(event)
      .set({ status: 'scheduled' })
      .where(eq(event.id, fixture.eventId));
    const details = (location: string) =>
      app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/cycles/${cycleId}/events/${fixture.eventId}/details`,
        payload: { title: 'Sunday', location },
      });

    const padded = await details('  Annex  ');
    expect(padded.statusCode).toBe(200);
    expect(padded.json().event.location).toBe('Annex');

    const blank = await details('   ');
    expect(blank.statusCode).toBe(200);
    expect(blank.json().event.location).toBeUndefined();
  });
});
