import { randomUUID } from 'node:crypto';
import {
  event,
  eventTimeBlock,
  shift,
  templatePrecedence,
  templateTimeBlock,
} from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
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
import type { EventTemplateId } from '@/domain/branded-ids';
import {
  ChurchId,
  MinistryId,
  UserId,
  VolunteerId,
} from '@/domain/branded-ids';
import type { Recurrence } from '@/domain/recurrence';
import { ProfileSeeder } from '@/domain/services/church-identity/profile-seeder';
import { CycleEventGenerator } from '@/domain/services/planning/cycle-event-generator';
import { toStoredPrecedence } from '@/domain/template-precedence';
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
const cycleRepository = new DrizzleCycleRepository({ db });

/** Church A is America/Sao_Paulo (UTC-3, no DST). */
const CHURCH_OCTOBER_1_NOON = '2026-10-01T15:00:00.000Z';

let app: FastifyTypedInstance;

beforeAll(async () => {
  const churchRepository = new DrizzleChurchRepository({ db });
  const eventRepository = new DrizzlePlanningEventRepository({ db });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  const templateRepository = new DrizzleEventTemplateRepository({ db });
  const staffingSeeder = new UsualSetupStaffingSeeder({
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
      new DrizzleMinistrySchedulingSettingsRepository({ db }),
  });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Real managers, repositories and AuthorityService decision; only the
  // session, the Active Church selection and the actor lookup are seams.
  const controller = new ChurchAdminControllers({
    sessionGateway: testSessionGateway(),
    cycleManager: new DbCycleManager({
      cycleRepository,
      eventRepository,
      churchRepository,
      unitOfWork,
      participationRepository,
      staffingSeeder,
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

afterEach(() => resetClock());

type Persona = 'admin' | 'member' | 'leader';

interface SignInInput {
  persona?: Persona;
}

/** A signed-in actor of Church A; a ChurchAdmin has no Volunteer profile. */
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
  startDate: string;
  endDate: string;
  state?: SeededCycleLifecycle;
}

function seedCycle({ state = 'draft', ...input }: SeedCycleInput) {
  return buildCycle({
    db,
    name: 'Seeded',
    state,
    ...input,
    startDate: parseCalendarDay({ value: input.startDate }),
    endDate: parseCalendarDay({ value: input.endDate }),
  });
}

const time = (value: string) => parseTimeOfDay({ value });

interface TemplateInput {
  churchId: string;
  name?: string;
  recurrence?: Recurrence;
  blocks?: {
    label: string;
    start: string;
    end: string;
    isPublic?: boolean;
    place?: string;
    placeAddressId?: string;
  }[];
}

/** Sunday by default, with one 19:00–21:00 block. */
async function seedTemplate({
  churchId,
  name = 'Sunday',
  recurrence = { kind: 'weekly', weekdays: [0] },
  blocks = [{ label: 'Service', start: '19:00', end: '21:00' }],
}: TemplateInput) {
  return buildEventTemplate({
    db,
    churchId,
    name,
    recurrence,
    blocks: blocks.map((block) => ({
      label: block.label,
      startTime: time(block.start),
      endTime: time(block.end),
      isPublic: block.isPublic,
      place: block.place,
      placeAddressId: block.placeAddressId,
    })),
  });
}

function apply(cycleId: string, templateIds: string[]) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/apply-templates`,
    payload: { templateIds },
  });
}

async function storedEvents(cycleId: string) {
  const rows = await db
    .select()
    .from(event)
    .where(eq(event.cycleId, cycleId))
    .orderBy(event.start);
  return rows.map((row) => ({
    id: row.id,
    start: row.start.toISOString(),
    end: row.end.toISOString(),
  }));
}

async function storedBlocks(cycleId: string) {
  const rows = await db
    .select({
      id: eventTimeBlock.id,
      eventId: eventTimeBlock.eventId,
      label: eventTimeBlock.label,
      isPublic: eventTimeBlock.isPublic,
      place: eventTimeBlock.place,
      placeAddressId: eventTimeBlock.placeAddressId,
      source: eventTimeBlock.sourceTemplateTimeBlockId,
      start: eventTimeBlock.startTime,
      end: eventTimeBlock.endTime,
    })
    .from(eventTimeBlock)
    .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
    .where(eq(event.cycleId, cycleId))
    .orderBy(eventTimeBlock.startTime, eventTimeBlock.label);
  return rows.map((row) => ({
    ...row,
    start: row.start.toISOString(),
    end: row.end.toISOString(),
  }));
}

/** Monday 12 – Sunday 25 October 2026: two Sundays, 18th and 25th. */
const FORTNIGHT = { startDate: '2026-10-12', endDate: '2026-10-25' };
const TWO_SUNDAYS = {
  generatedEventCount: 2,
  generatedEventTimeBlockCount: 2,
  leftoverEventTimeBlocks: [],
};
const NOTHING = {
  generatedEventCount: 0,
  generatedEventTimeBlockCount: 0,
  leftoverEventTimeBlocks: [],
};

describe('POST /admin/cycles/:cycleId/apply-templates', () => {
  it('adds one Event per selected template and matching day, then reports a no-op', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    const first = await apply(cycle.id, [sunday.template.id]);
    const again = await apply(cycle.id, [sunday.template.id]);

    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual(TWO_SUNDAYS);
    expect(again.json()).toEqual(NOTHING);
    expect(await storedEvents(cycle.id)).toHaveLength(2);
  });

  it('copies Publico and place onto each generated block, independently of the template afterwards', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({
      churchId: seed.churchAId,
      blocks: [
        {
          label: 'Service',
          start: '19:00',
          end: '21:00',
          isPublic: true,
          place: 'Main hall',
        },
        { label: 'Prayer', start: '18:00', end: '18:30' },
      ],
    });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    await apply(cycle.id, [sunday.template.id]);
    const copied = await storedBlocks(cycle.id);

    expect(
      copied.map(({ label, isPublic, place }) => ({ label, isPublic, place })),
    ).toEqual([
      { label: 'Prayer', isPublic: false, place: null },
      { label: 'Service', isPublic: true, place: 'Main hall' },
      { label: 'Prayer', isPublic: false, place: null },
      { label: 'Service', isPublic: true, place: 'Main hall' },
    ]);

    // Editing the template leaves generated blocks untouched ...
    const [service, prayer] = [...sunday.blocks].sort((a, b) =>
      b.label.localeCompare(a.label),
    );
    const edit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/event-templates/${sunday.template.id}`,
      payload: {
        name: 'Sunday',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [
          {
            id: service?.id,
            label: 'Service',
            startTime: '19:00',
            endTime: '21:00',
            isPublic: false,
            place: 'Annex',
          },
          {
            id: prayer?.id,
            label: 'Prayer',
            startTime: '18:00',
            endTime: '18:30',
          },
        ],
      } as never,
    });
    expect(edit.statusCode).toBe(200);
    expect(await storedBlocks(cycle.id)).toEqual(copied);

    // ... and editing a generated block leaves the template untouched.
    await db
      .update(eventTimeBlock)
      .set({ isPublic: false, place: 'Garden' })
      .where(eq(eventTimeBlock.id, copied[1]?.id ?? ''));
    const stored = await db
      .select()
      .from(templateTimeBlock)
      .where(eq(templateTimeBlock.id, service?.id ?? ''));
    expect(stored[0]).toMatchObject({ isPublic: false, place: 'Annex' });
  });

  it('copies a Church Address place as the reference, not as text', async () => {
    const seed = await signIn();
    const addressId = await insertChurchAddress({
      db,
      churchId: seed.churchAId,
    });
    const sunday = await seedTemplate({
      churchId: seed.churchAId,
      blocks: [
        {
          label: 'Service',
          start: '19:00',
          end: '21:00',
          isPublic: true,
          placeAddressId: addressId,
        },
      ],
    });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    await apply(cycle.id, [sunday.template.id]);

    expect(
      (await storedBlocks(cycle.id)).map(({ place, placeAddressId }) => ({
        place,
        placeAddressId,
      })),
    ).toEqual([
      { place: null, placeAddressId: addressId },
      { place: null, placeAddressId: addressId },
    ]);
  });

  it('generates a mixed monthly template on the calendar-month days it names, each once', async () => {
    const seed = await signIn();
    const monthly = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Monthly',
      recurrence: {
        kind: 'monthly',
        entries: [
          { kind: 'nthWeekday', ordinal: 1, weekday: 0 },
          { kind: 'nthWeekday', ordinal: 5, weekday: 0 },
          { kind: 'nthWeekday', ordinal: 'last', weekday: 6 },
          { kind: 'dayOfMonth', day: 31 },
        ],
      },
    });
    // Starts mid-October, after its 1st Sunday (4th); November has no 31st.
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-10-12',
      endDate: '2026-11-30',
    });

    const res = await apply(cycle.id, [monthly.template.id]);

    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      generatedEventCount: 4,
      generatedEventTimeBlockCount: 4,
      leftoverEventTimeBlocks: [],
    });
    // 19:00 in the Church Timezone (UTC-3) is 22:00 UTC the same day.
    expect((await storedEvents(cycle.id)).map((row) => row.start)).toEqual([
      '2026-10-31T22:00:00.000Z',
      '2026-11-01T22:00:00.000Z',
      '2026-11-28T22:00:00.000Z',
      '2026-11-29T22:00:00.000Z',
    ]);
  });

  it('applies an edited Recurrence only from then on, keeping block identity', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const [block] = sunday.blocks;
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });
    await apply(cycle.id, [sunday.template.id]);
    const before = await storedEvents(cycle.id);

    const edit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/event-templates/${sunday.template.id}`,
      payload: {
        name: 'Sunday',
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'dayOfMonth', day: 20 }],
        },
        blocks: [
          {
            id: block?.id,
            label: 'Service',
            startTime: '19:00',
            endTime: '21:00',
          },
        ],
      },
    });
    const again = await apply(cycle.id, [sunday.template.id]);

    expect(edit.statusCode).toBe(200);
    expect(edit.json().blocks.map((saved: { id: string }) => saved.id)).toEqual(
      [block?.id],
    );
    expect(again.json()).toEqual({
      generatedEventCount: 1,
      generatedEventTimeBlockCount: 1,
      leftoverEventTimeBlocks: [],
    });
    const after = await storedEvents(cycle.id);
    expect(
      after.filter((row) => before.some((old) => old.id === row.id)),
    ).toEqual(before);
    expect(after.map((row) => row.start)).toEqual([
      '2026-10-18T22:00:00.000Z',
      '2026-10-20T22:00:00.000Z',
      '2026-10-25T22:00:00.000Z',
    ]);
    expect(
      new Set((await storedBlocks(cycle.id)).map((row) => row.source)),
    ).toEqual(new Set([block?.id]));
  });

  it('includes both bounds and ignores nonmatching days', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    // Sunday 18 – Sunday 25 includes both Sundays; Monday 19 – Saturday 24 none.
    const bounds = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-10-18',
      endDate: '2026-10-25',
    });
    const between = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-11-02',
      endDate: '2026-11-07',
    });

    expect((await apply(bounds.id, [sunday.template.id])).json()).toEqual(
      TWO_SUNDAYS,
    );
    expect((await apply(between.id, [sunday.template.id])).json()).toEqual(
      NOTHING,
    );
  });

  it('deduplicates repeated ids and lets templates share a weekday', async () => {
    const seed = await signIn();
    const early = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Early',
    });
    const late = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Late',
      blocks: [{ label: 'Late', start: '20:00', end: '22:00' }],
    });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    const response = await apply(cycle.id, [
      early.template.id,
      late.template.id,
      early.template.id,
    ]);

    expect(response.json()).toEqual({
      generatedEventCount: 4,
      generatedEventTimeBlockCount: 4,
      leftoverEventTimeBlocks: [],
    });
  });

  it('refuses an empty selection with VALIDATION_ERROR', async () => {
    const seed = await signIn();
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    const response = await apply(cycle.id, []);

    expect(response.statusCode).toBe(422);
    expect(response.json().error).toBe('VALIDATION_ERROR');
  });

  it('fails a mixed valid, missing and foreign selection with 404 and writes nothing', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const foreign = await seedTemplate({ churchId: seed.churchBId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    for (const stranger of [randomUUID(), foreign.template.id, 'not-a-uuid']) {
      const response = await apply(cycle.id, [sunday.template.id, stranger]);
      expect(response.statusCode).toBe(404);
    }
    expect(await storedEvents(cycle.id)).toEqual([]);
  });

  it.each([
    'sent',
    'past-from-sent',
  ] as const)('refuses a %s Cycle with ILLEGAL_STATE_TRANSITION', async (state) => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      state,
      ...FORTNIGHT,
    });

    const response = await apply(cycle.id, [sunday.template.id]);

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('ILLEGAL_STATE_TRANSITION');
    expect(await storedEvents(cycle.id)).toEqual([]);
  });

  it('refuses a Draft whose last day has elapsed', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-09-07',
      endDate: '2026-09-20',
    });

    const response = await apply(cycle.id, [sunday.template.id]);

    expect(response.statusCode).toBe(409);
  });

  it('keeps retimed blocks, adds only missing blocks and never matches by name', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({
      churchId: seed.churchAId,
      blocks: [
        { label: 'Service', start: '19:00', end: '21:00' },
        { label: 'Prayer', start: '18:00', end: '18:30' },
      ],
    });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });
    await apply(cycle.id, [sunday.template.id]);
    const [firstEvent] = await storedEvents(cycle.id);
    const before = await storedBlocks(cycle.id);
    const prayer = before.find(
      (block) => block.label === 'Prayer' && block.eventId === firstEvent?.id,
    );
    const service = before.find(
      (block) => block.label === 'Service' && block.eventId === firstEvent?.id,
    );
    // Retime and rename the Service copy; hard-delete the Prayer copy.
    await db
      .update(eventTimeBlock)
      .set({
        label: 'Renamed',
        startTime: new Date('2026-10-19T00:30:00Z'),
        endTime: new Date('2026-10-19T01:00:00Z'),
      })
      .where(eq(eventTimeBlock.id, service?.id ?? ''));
    await db
      .delete(eventTimeBlock)
      .where(eq(eventTimeBlock.id, prayer?.id ?? ''));

    const response = await apply(cycle.id, [sunday.template.id]);
    const after = await storedBlocks(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 0,
      generatedEventTimeBlockCount: 1,
      leftoverEventTimeBlocks: [],
    });
    expect(after).toHaveLength(before.length);
    const kept = after.find((block) => block.id === service?.id);
    expect(kept).toMatchObject({
      label: 'Renamed',
      start: '2026-10-19T00:30:00.000Z',
    });
    expect(after.find((block) => block.id === prayer?.id)).toBeUndefined();
  });

  it('recreates a hard-deleted occurrence but never revives a cancelled one', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });
    await apply(cycle.id, [sunday.template.id]);
    const [deleted, cancelled] = await storedEvents(cycle.id);
    await db.delete(event).where(eq(event.id, deleted?.id ?? ''));
    await db
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.id, cancelled?.id ?? ''));

    const response = await apply(cycle.id, [sunday.template.id]);
    const events = await storedEvents(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 1,
      generatedEventTimeBlockCount: 1,
      leftoverEventTimeBlocks: [],
    });
    expect(events).toHaveLength(2);
    expect(events.map((row) => row.id)).toContain(cancelled?.id);
    expect(events.map((row) => row.id)).not.toContain(deleted?.id);
    const [stillCancelled] = await db
      .select()
      .from(event)
      .where(eq(event.id, cancelled?.id ?? ''));
    expect(stillCancelled?.status).toBe('cancelled');
  });

  it('contains every block in the Event, including an overnight block on the last day', async () => {
    const seed = await signIn();
    const vigil = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Vigil',
      blocks: [
        { label: 'Overnight', start: '20:00', end: '04:00' },
        { label: 'Short', start: '21:00', end: '22:00' },
      ],
    });
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-10-25',
      endDate: '2026-10-25',
    });

    const response = await apply(cycle.id, [vigil.template.id]);
    const [generated] = await storedEvents(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 1,
      generatedEventTimeBlockCount: 2,
      leftoverEventTimeBlocks: [],
    });
    // Overnight ends 04:00 on the 26th, after the later-starting block.
    expect(generated).toMatchObject({
      start: '2026-10-25T23:00:00.000Z',
      end: '2026-10-26T07:00:00.000Z',
    });
  });

  it('expands an existing Event only as far as appended blocks need', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({
      churchId: seed.churchAId,
      blocks: [{ label: 'Service', start: '19:00', end: '21:00' }],
    });
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-10-18',
      endDate: '2026-10-18',
    });
    await apply(cycle.id, [sunday.template.id]);
    const [original] = await storedEvents(cycle.id);
    // The template later gains an early and an overnight block.
    await db.execute(sql`
      INSERT INTO template_time_block (church_id, template_id, label, start_time, end_time, "order")
      VALUES (${seed.churchAId}, ${sunday.template.id}, 'Early', '08:00', '09:00', 1),
             (${seed.churchAId}, ${sunday.template.id}, 'Night', '22:00', '03:00', 2)`);

    const response = await apply(cycle.id, [sunday.template.id]);
    const [expanded] = await storedEvents(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 0,
      generatedEventTimeBlockCount: 2,
      leftoverEventTimeBlocks: [],
    });
    expect(expanded?.id).toBe(original?.id);
    expect(expanded).toMatchObject({
      start: '2026-10-18T11:00:00.000Z',
      end: '2026-10-19T06:00:00.000Z',
    });
  });

  it('creates calendar copies only: no staffing', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    await apply(cycle.id, [sunday.template.id]);

    expect(await db.select().from(shift)).toEqual([]);
    const events = await db
      .select()
      .from(event)
      .where(eq(event.cycleId, cycle.id));
    expect(events.every((row) => row.status === 'draft')).toBe(true);
  });

  it('rolls back every write when a later insertion fails', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const doomed = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Doomed',
      recurrence: { kind: 'weekly', weekdays: [1] },
      blocks: [{ label: 'Boom', start: '10:00', end: '11:00' }],
    });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });
    await db.execute(sql`
      CREATE FUNCTION fail_boom() RETURNS trigger AS $$
      BEGIN
        IF NEW.label = 'Boom' THEN RAISE EXCEPTION 'boom'; END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await db.execute(sql`
      CREATE TRIGGER fail_boom BEFORE INSERT ON event_time_block
      FOR EACH ROW EXECUTE FUNCTION fail_boom()`);
    try {
      const response = await apply(cycle.id, [
        sunday.template.id,
        doomed.template.id,
      ]);

      expect(response.statusCode).toBe(500);
      expect(await storedEvents(cycle.id)).toEqual([]);
    } finally {
      await db.execute(sql`DROP TRIGGER fail_boom ON event_time_block`);
      await db.execute(sql`DROP FUNCTION fail_boom()`);
    }
  });

  it('produces one generated set under concurrent Apply requests', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });

    const responses = await Promise.all([
      apply(cycle.id, [sunday.template.id]),
      apply(cycle.id, [sunday.template.id]),
    ]);

    const totals = responses.map((response) => response.json());
    expect(totals).toContainEqual(TWO_SUNDAYS);
    expect(totals).toContainEqual(NOTHING);
    expect(await storedEvents(cycle.id)).toHaveLength(2);
    expect(await storedBlocks(cycle.id)).toHaveLength(2);
  });

  it('serializes with Send: a Draft applied first is sent whole, otherwise Apply is refused', async () => {
    const seed = await signIn();
    const saturday = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Saturday',
      recurrence: { kind: 'weekly', weekdays: [6] },
    });
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const cycle = await seedCycle({ churchId: seed.churchAId, ...FORTNIGHT });
    // Send refuses an empty Draft, so the Cycle already holds Events.
    expect((await apply(cycle.id, [saturday.template.id])).statusCode).toBe(
      201,
    );

    const [applied, sent] = await Promise.all([
      apply(cycle.id, [sunday.template.id]),
      app.inject({
        method: 'POST',
        url: `/api/v1/admin/cycles/${cycle.id}/send`,
      }),
    ]);

    const rows = await db
      .select()
      .from(event)
      .where(eq(event.cycleId, cycle.id));
    expect(sent.statusCode).toBe(204);
    expect(rows.every((row) => row.status === 'scheduled')).toBe(true);
    if (applied.statusCode === 201) {
      expect(rows).toHaveLength(4);
    } else {
      expect(applied.statusCode).toBe(409);
      expect(rows.map((row) => row.title)).toEqual(['Saturday', 'Saturday']);
    }
  });
});

/** 1–11 October 2026: Sundays are the 4th (the 1st Sunday) and the 11th. */
const FIRST_TWO_SUNDAYS = { startDate: '2026-10-01', endDate: '2026-10-11' };
const FIRST_SUNDAY: Recurrence = {
  kind: 'monthly',
  entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
};

async function seedWinnerOverWeekly(churchId: string) {
  const loser = await seedTemplate({
    churchId,
    name: 'Sunday',
    blocks: [
      { label: 'Early', start: '17:00', end: '18:00' },
      { label: 'Service', start: '19:00', end: '21:00' },
    ],
  });
  const winner = await seedTemplate({
    churchId,
    name: 'First Sunday',
    recurrence: FIRST_SUNDAY,
    blocks: [{ label: 'Communion', start: '19:30', end: '20:30' }],
  });
  return { loser, winner };
}

async function storeWinner(
  churchId: string,
  winnerId: string,
  loserId: string,
) {
  const stored = toStoredPrecedence({
    templateId: winnerId as EventTemplateId,
    otherTemplateId: loserId as EventTemplateId,
    answer: 'thisWins',
  });
  await db.insert(templatePrecedence).values({ churchId, ...stored });
}

describe('Apply honours Template Precedence', () => {
  it('adds every block of a loser applied without its winner', async () => {
    const seed = await signIn();
    const { loser, winner } = await seedWinnerOverWeekly(seed.churchAId);
    await storeWinner(seed.churchAId, winner.template.id, loser.template.id);
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      ...FIRST_TWO_SUNDAYS,
    });

    const response = await apply(cycle.id, [loser.template.id]);
    const blocks = await storedBlocks(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 2,
      generatedEventTimeBlockCount: 4,
      leftoverEventTimeBlocks: [],
    });
    expect(
      blocks.map((block) => [block.start.slice(0, 10), block.label]),
    ).toEqual([
      ['2026-10-04', 'Early'],
      ['2026-10-04', 'Service'],
      ['2026-10-11', 'Early'],
      ['2026-10-11', 'Service'],
    ]);
  });

  it('skips only the loser blocks overlapping the winner on winner days when both are applied', async () => {
    const seed = await signIn();
    const { loser, winner } = await seedWinnerOverWeekly(seed.churchAId);
    await storeWinner(seed.churchAId, winner.template.id, loser.template.id);
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      ...FIRST_TWO_SUNDAYS,
    });

    const response = await apply(cycle.id, [
      loser.template.id,
      winner.template.id,
    ]);
    const blocks = await storedBlocks(cycle.id);

    expect(response.json()).toEqual({
      generatedEventCount: 3,
      generatedEventTimeBlockCount: 4,
      leftoverEventTimeBlocks: [],
    });
    expect(
      blocks.map((block) => [block.start.slice(0, 10), block.label]),
    ).toEqual([
      ['2026-10-04', 'Early'],
      ['2026-10-04', 'Communion'],
      ['2026-10-11', 'Early'],
      ['2026-10-11', 'Service'],
    ]);
  });

  it('creates no loser Event on a winner day when every block of the loser overlaps the winner', async () => {
    const seed = await signIn();
    const loser = await seedTemplate({
      churchId: seed.churchAId,
      name: 'Sunday',
      blocks: [{ label: 'Service', start: '19:00', end: '21:00' }],
    });
    const winner = await seedTemplate({
      churchId: seed.churchAId,
      name: 'First Sunday',
      recurrence: FIRST_SUNDAY,
      blocks: [{ label: 'Communion', start: '19:30', end: '20:30' }],
    });
    await storeWinner(seed.churchAId, winner.template.id, loser.template.id);
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      ...FIRST_TWO_SUNDAYS,
    });

    const response = await apply(cycle.id, [
      loser.template.id,
      winner.template.id,
    ]);
    const blocks = await storedBlocks(cycle.id);

    expect(response.json()).toMatchObject({
      generatedEventCount: 2,
      generatedEventTimeBlockCount: 2,
    });
    expect(
      blocks.map((block) => [block.start.slice(0, 10), block.label]),
    ).toEqual([
      ['2026-10-04', 'Communion'],
      ['2026-10-11', 'Service'],
    ]);
  });

  it('deletes nothing and lists the loser blocks already in the Cycle on winner days', async () => {
    const seed = await signIn();
    const { loser, winner } = await seedWinnerOverWeekly(seed.churchAId);
    const cycle = await seedCycle({
      churchId: seed.churchAId,
      ...FIRST_TWO_SUNDAYS,
    });
    await apply(cycle.id, [loser.template.id]);
    const before = await storedBlocks(cycle.id);
    await storeWinner(seed.churchAId, winner.template.id, loser.template.id);

    const response = await apply(cycle.id, [
      loser.template.id,
      winner.template.id,
    ]);
    const after = await storedBlocks(cycle.id);

    const { leftoverEventTimeBlocks } = response.json();
    expect(leftoverEventTimeBlocks).toHaveLength(1);
    expect(leftoverEventTimeBlocks[0]).toMatchObject({
      label: 'Service',
      loserTemplateName: 'Sunday',
      winnerTemplateName: 'First Sunday',
      startTime: '2026-10-04T22:00:00.000Z',
    });
    expect(after).toEqual(expect.arrayContaining(before));
    expect(after.length).toBe(before.length + 1);
    expect(response.json()).toMatchObject({ generatedEventCount: 1 });
  });
});

describe('Apply templates access', () => {
  it('returns 401 when signed out', async () => {
    mockGetSession.mockResolvedValue(null as never);

    const response = await apply(randomUUID(), [randomUUID()]);

    expect(response.statusCode).toBe(401);
  });

  it.each([
    'member',
    'leader',
  ] as const)('returns 403 to a %s without the ChurchAdmin capability', async (persona) => {
    await signIn({ persona });

    const response = await apply(randomUUID(), [randomUUID()]);

    expect(response.statusCode).toBe(403);
  });

  it('scopes a foreign Church Cycle to 404 for an admin without a Volunteer profile', async () => {
    const seed = await signIn();
    const sunday = await seedTemplate({ churchId: seed.churchAId });
    const foreign = await seedCycle({ churchId: seed.churchBId, ...FORTNIGHT });
    const own = await seedCycle({
      churchId: seed.churchAId,
      startDate: '2026-12-07',
      endDate: '2026-12-20',
    });

    expect((await apply(foreign.id, [sunday.template.id])).statusCode).toBe(
      404,
    );
    expect((await apply(own.id, [sunday.template.id])).statusCode).toBe(201);
  });
});
