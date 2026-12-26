import { appConfig } from '@church/app-config';
import { event, eventTimeBlock, ministryParticipation } from '@church/db';
import { fromDate, resetClock, setTestClock } from '@lunalabs/time';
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
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DbMinistrySchedulingManager } from '@/modules/scheduling/application/db-ministry-scheduling-manager';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { buildSector } from '@/seeds/builders/ministry';
import { buildEvent, buildEventTimeBlock } from '@/seeds/builders/scheduling';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  asTxContext,
  DrizzleTransactionContext,
} from '@/shared/infrastructure/repositories/drizzle-transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import {
  createSchedulingManagers,
  seedInclusion,
  seedRequirement,
  seedRole,
  seedShift,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { compareStatementCounts } from '@/tests/test-support/statement-count';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const activeChurchResolver = { resolve: vi.fn() };
const authorityGuard = {
  decidePermissionAnywhere: vi.fn(),
  decideMinistryPermission: vi.fn(),
};

let app: FastifyTypedInstance;
let participationReader: ReturnType<
  typeof createSchedulingManagers
>['participationModules']['participationReader'];
const ministrySchedulingManager = new DbMinistrySchedulingManager({
  ministryRepository: new DrizzleMinistryRepository({
    db: schedulingTestDb,
    reviewAnswers: [],
  }),
  ministrySchedulingSettingsRepository:
    new DrizzleMinistrySchedulingSettingsRepository({ db: schedulingTestDb }),
  unitOfWork: new DrizzleUnitOfWork({ db: schedulingTestDb }),
});

beforeAll(async () => {
  const managers = createSchedulingManagers();
  participationReader = managers.participationModules.participationReader;
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new PrepareControllers({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    ...managers.participationModules,
    availabilityCheckManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: authorityGuard as never,
    schedulingAuthority: authorityGuard as never,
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

afterEach(() => resetClock());

beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
});

interface SeedBlockInput {
  title: string;
  start: string;
  end: string;
  included: boolean;
  headcount: boolean;
}

async function seedCycle() {
  const seed = await seedSchedulingPhase3Base();
  mockGetSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: seed.churchAId,
    volunteerId: seed.adminVolunteerId,
    autoSelected: false,
  });
  authorityGuard.decidePermissionAnywhere.mockResolvedValue({ allowed: true });
  authorityGuard.decideMinistryPermission.mockResolvedValue({ allowed: true });
  const churchId = seed.churchAId;
  const ministryId = seed.ministryAId;
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'September 2026',
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2026-10-01T00:00:00.000Z'),
    state: 'open',
  });
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const sector = await buildSector({
    db: schedulingTestDb,
    churchId,
    ministryId,
    name: 'Room',
  });

  async function seedBlock({
    title,
    start,
    end,
    included,
    headcount,
  }: SeedBlockInput) {
    const graph = await createSchedulingPhase3EventGraph({
      churchId,
      cycleId: cycle.id,
      ministryId,
      title,
      start: new Date(start),
      end: new Date(end),
      status: 'scheduled',
    });
    const scope = {
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
    };
    if (included) await seedInclusion(scope);
    const blockShift = await seedShift({
      ...scope,
      startTime: new Date(start),
      endTime: new Date(end),
      label: title,
    });
    if (headcount) {
      await seedRequirement({
        churchId,
        participationId: graph.participation.id,
        shiftId: blockShift.id,
        roleId: role.id,
        sectorId: sector.id,
        peopleNeeded: 2,
      });
    }
  }

  // Church timezone is America/Sao_Paulo (UTC-3).
  // Sunday 09:00-11:00 on the 6th, served, no headcount: needs attention.
  await seedBlock({
    title: 'Sunday Worship',
    start: '2026-09-06T12:00:00.000Z',
    end: '2026-09-06T14:00:00.000Z',
    included: true,
    headcount: false,
  });
  // 22:30-00:00 local on the 6th, but already the 7th in UTC.
  await seedBlock({
    title: 'Night Vigil',
    start: '2026-09-07T01:30:00.000Z',
    end: '2026-09-07T03:00:00.000Z',
    included: true,
    headcount: true,
  });
  // Wednesday 19:00-20:00 local, not served.
  await seedBlock({
    title: 'Midweek',
    start: '2026-09-09T22:00:00.000Z',
    end: '2026-09-09T23:00:00.000Z',
    included: false,
    headcount: false,
  });
  return { churchId, cycleId: cycle.id, ministryId, seedBlock };
}

interface FilteredViewInput {
  scope: Awaited<ReturnType<typeof seedCycle>>;
  query?: string;
}

async function getView({ scope, query = '' }: FilteredViewInput) {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/prepare/cycles/${scope.cycleId}/participation?ministryId=${scope.ministryId}${query}`,
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

function titles(view: { events: { event: { title: string } }[] }): string[] {
  return view.events.map(({ event }) => event.title);
}

const ALL_DAYS = ['2026-09-06', '2026-09-09'];
const TOTALS = { blocks: 3, needsAttention: 1 };

describe('GET /prepare/cycles/:cycleId/participation filters', () => {
  it('orders blocks by start and reports unfiltered markers and totals', async () => {
    const scope = await seedCycle();
    const view = await getView({ scope });
    expect(titles(view)).toEqual(['Sunday Worship', 'Night Vigil', 'Midweek']);
    expect(view.dayMarkers).toEqual(ALL_DAYS);
    expect(view.totals).toEqual(TOTALS);
  });

  it('filters by church-local day, not the UTC day', async () => {
    const scope = await seedCycle();
    const view = await getView({ scope, query: '&day=2026-09-06' });
    expect(titles(view)).toEqual(['Sunday Worship', 'Night Vigil']);
    expect(view.dayMarkers).toEqual(ALL_DAYS);
    expect(view.totals).toEqual(TOTALS);
  });

  it('searches the Event title and block label case-insensitively', async () => {
    const scope = await seedCycle();
    expect(titles(await getView({ scope, query: '&q=%20VIGIL' }))).toEqual([
      'Night Vigil',
    ]);
    const byLabel = await getView({ scope, query: '&q=generated' });
    expect(titles(byLabel)).toHaveLength(3);
    expect(titles(await getView({ scope, query: '&q=nothing' }))).toEqual([]);
  });

  it('ignores accents in the Event title search', async () => {
    const scope = await seedCycle();
    await schedulingTestDb
      .update(event)
      .set({ title: 'Sílvia Conceição' })
      .where(eq(event.title, 'Night Vigil'));

    for (const q of ['silvia', 'S%C3%ADlvia', 'conceicao']) {
      expect(titles(await getView({ scope, query: `&q=${q}` })), q).toEqual([
        'Sílvia Conceição',
      ]);
    }
  });

  it('filters by time window in the church timezone for each mode', async () => {
    const scope = await seedCycle();
    const starts = await getView({
      scope,
      query: '&timeFrom=09:00&timeTo=11:00',
    });
    expect(titles(starts)).toEqual(['Sunday Worship']);
    const openEnded = await getView({ scope, query: '&timeFrom=19:00' });
    expect(titles(openEnded)).toEqual(['Night Vigil', 'Midweek']);
    const ends = await getView({
      scope,
      query: '&timeMode=ends&timeFrom=11:00&timeTo=11:00',
    });
    expect(titles(ends)).toEqual(['Sunday Worship']);
    const within = await getView({
      scope,
      query: '&timeMode=within&timeFrom=18:00&timeTo=21:00',
    });
    expect(titles(within)).toEqual(['Midweek']);
  });

  it('keeps only served blocks that need a headcount', async () => {
    const scope = await seedCycle();
    const view = await getView({ scope, query: '&needsAttention=true' });
    expect(titles(view)).toEqual(['Sunday Worship']);
    expect(view.totals).toEqual(TOTALS);
  });

  it('leaves cancelled Events and time blocks out of needs attention and coverage', async () => {
    const scope = await seedCycle();
    await schedulingTestDb
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.title, 'Sunday Worship'));
    const vigil = schedulingTestDb
      .select({ id: event.id })
      .from(event)
      .where(eq(event.title, 'Night Vigil'));
    await schedulingTestDb
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(inArray(eventTimeBlock.eventId, vigil));

    const view = await getView({ scope });
    expect(view.totals).toEqual({ blocks: 3, needsAttention: 0 });
    expect(
      titles(await getView({ scope, query: '&needsAttention=true' })),
    ).toEqual([]);
    const vigilBlock = view.events.find(
      ({ event: { title } }: { event: { title: string } }) =>
        title === 'Night Vigil',
    )?.eventTimeBlocks[0];
    expect(vigilBlock?.answerCoverage).toEqual({ available: 0, needed: null });
  });

  it('leaves hidden cancelled scopes out, and brings them back when shown', async () => {
    const scope = await seedCycle();
    const vigil = schedulingTestDb
      .select({ id: event.id })
      .from(event)
      .where(eq(event.title, 'Night Vigil'));
    // A hidden cancelled Event, and a hidden cancelled block under a live one.
    const setHidden = async (isHidden: boolean) => {
      await schedulingTestDb
        .update(event)
        .set({ status: 'cancelled', isHidden })
        .where(eq(event.title, 'Sunday Worship'));
      await schedulingTestDb
        .update(eventTimeBlock)
        .set({ status: 'cancelled', isHidden })
        .where(inArray(eventTimeBlock.eventId, vigil));
    };

    await setHidden(true);
    const hidden = await getView({ scope });
    expect(titles(hidden)).toEqual(['Midweek']);
    expect(hidden.dayMarkers).toEqual(['2026-09-09']);
    expect(hidden.totals).toEqual({ blocks: 1, needsAttention: 0 });

    await setHidden(false);
    const shown = await getView({ scope });
    expect(titles(shown)).toEqual(['Sunday Worship', 'Night Vigil', 'Midweek']);
    expect(shown.dayMarkers).toEqual(ALL_DAYS);
    expect(shown.totals).toEqual({ blocks: 3, needsAttention: 0 });
  });

  it('combines filters', async () => {
    const scope = await seedCycle();
    const view = await getView({
      scope,
      query: '&day=2026-09-06&needsAttention=true&q=sunday',
    });
    expect(titles(view)).toEqual(['Sunday Worship']);
  });
});

describe('GET /prepare/cycles/:cycleId/participation statements', () => {
  function viewRequest(scope: Awaited<ReturnType<typeof seedCycle>>) {
    return {
      method: 'GET',
      url: `/api/v1/prepare/cycles/${scope.cycleId}/participation?ministryId=${scope.ministryId}`,
    } as const;
  }

  it('costs the same statements for one and several Events', async () => {
    const scope = await seedCycle();
    const { small, large } = await compareStatementCounts({
      app,
      requests: [viewRequest(scope)],
      grow: async () => {
        for (const day of [13, 20, 27]) {
          await scope.seedBlock({
            title: `Sunday ${day}`,
            start: `2026-09-${day}T12:00:00.000Z`,
            end: `2026-09-${day}T14:00:00.000Z`,
            included: true,
            headcount: true,
          });
        }
      },
    });

    expect(titles(large[0]?.response.json() ?? { events: [] })).toHaveLength(6);
    expect(large[0]?.statements).toBe(small[0]?.statements);
  });

  it('creates every missing participation in one insert, on the read', async () => {
    const scope = await seedCycle();
    const addUnplannedEvent = async (day: number) => {
      const start = fromDate({
        date: new Date(`2026-09-${day}T12:00:00.000Z`),
      });
      const end = fromDate({ date: new Date(`2026-09-${day}T14:00:00.000Z`) });
      const unplanned = await buildEvent({
        db: schedulingTestDb,
        churchId: scope.churchId,
        cycleId: scope.cycleId,
        title: `Unplanned ${day}`,
        start,
        end,
        status: 'scheduled',
      });
      await buildEventTimeBlock({
        db: schedulingTestDb,
        churchId: scope.churchId,
        eventId: unplanned.id,
        start,
        end,
      });
    };
    await addUnplannedEvent(13);

    const { small, large } = await compareStatementCounts({
      app,
      requests: [viewRequest(scope)],
      grow: async () => {
        for (const day of [20, 27]) await addUnplannedEvent(day);
      },
    });

    expect(titles(large[0]?.response.json() ?? { events: [] })).toHaveLength(6);
    expect(large[0]?.statements).toBe(small[0]?.statements);
    const participations = await schedulingTestDb
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.ministryId, scope.ministryId));
    expect(participations).toHaveLength(6);
  });
});

describe('create-on-read with two leaders at once', () => {
  async function lockWaiters(): Promise<number> {
    const { rows } = await schedulingTestDb.execute<{ waiting: number }>(
      sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    return rows[0]?.waiting ?? 0;
  }

  it('gives both the one participation when their reads create it at the same time', async () => {
    const scope = await seedCycle();
    const start = fromDate({ date: new Date('2026-09-13T12:00:00.000Z') });
    const end = fromDate({ date: new Date('2026-09-13T14:00:00.000Z') });
    const unplanned = await buildEvent({
      db: schedulingTestDb,
      churchId: scope.churchId,
      cycleId: scope.cycleId,
      title: 'Unplanned 13',
      start,
      end,
      status: 'scheduled',
    });
    const input = {
      churchId: ChurchId.from(scope.churchId),
      ministryId: MinistryId.from(scope.ministryId),
      eventIds: [EventId.from(unplanned.id)],
    };

    // Leader A creates it and holds the transaction open; leader B's insert
    // then waits on the unique index until A commits.
    let commitA = () => {};
    let created = () => {};
    const aCreated = new Promise<void>((resolve) => {
      created = resolve;
    });
    const inTransaction = (
      tx: Parameters<Parameters<typeof schedulingTestDb.transaction>[0]>[0],
    ) => asTxContext(new DrizzleTransactionContext({ tx }));
    const leaderA = schedulingTestDb.transaction(async (tx) => {
      const rows = await participationReader.getOrCreateParticipations({
        ...input,
        tx: inTransaction(tx),
      });
      created();
      await new Promise<void>((resolve) => {
        commitA = resolve;
      });
      return rows;
    });
    await aCreated;
    const leaderB = schedulingTestDb.transaction((tx) =>
      participationReader.getOrCreateParticipations({
        ...input,
        tx: inTransaction(tx),
      }),
    );
    await expect.poll(lockWaiters, { timeout: 10_000 }).toBeGreaterThan(0);
    commitA();

    const [rowsA, rowsB] = await Promise.all([leaderA, leaderB]);
    expect(rowsB.map(({ id }) => id)).toEqual(rowsA.map(({ id }) => id));
    const stored = await schedulingTestDb
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, unplanned.id));
    expect(stored).toHaveLength(1);
  });

  it('creates no participation for a Stopping Ministry when both reads run at once, and neither fails', async () => {
    const scope = await seedCycle();
    // Before Sunday Worship ends, so the Ministry still has work under way.
    setTestClock({
      instant: fromDate({ date: new Date('2026-09-01T12:00:00.000Z') }),
    });
    const ministry = {
      churchId: ChurchId.from(scope.churchId),
      ministryId: MinistryId.from(scope.ministryId),
    };
    await ministrySchedulingManager.updateMinistryScheduling({
      ...ministry,
      serving: false,
    });
    expect(
      await ministrySchedulingManager.getMinistryScheduling(ministry),
    ).toMatchObject({ state: 'stopping' });
    const start = fromDate({ date: new Date('2026-09-13T12:00:00.000Z') });
    const end = fromDate({ date: new Date('2026-09-13T14:00:00.000Z') });
    const unplanned = await buildEvent({
      db: schedulingTestDb,
      churchId: scope.churchId,
      cycleId: scope.cycleId,
      title: 'Unplanned 13',
      start,
      end,
      status: 'scheduled',
    });
    const input = { ...ministry, eventIds: [EventId.from(unplanned.id)] };

    // Leader A reads and holds the transaction open while leader B reads.
    let commitA = () => {};
    let read = () => {};
    const aRead = new Promise<void>((resolve) => {
      read = resolve;
    });
    const inTransaction = (
      tx: Parameters<Parameters<typeof schedulingTestDb.transaction>[0]>[0],
    ) => asTxContext(new DrizzleTransactionContext({ tx }));
    const leaderA = schedulingTestDb.transaction(async (tx) => {
      const rows = await participationReader.getOrCreateParticipations({
        ...input,
        tx: inTransaction(tx),
      });
      read();
      await new Promise<void>((resolve) => {
        commitA = resolve;
      });
      return rows;
    });
    await aRead;
    const leaderB = schedulingTestDb.transaction((tx) =>
      participationReader.getOrCreateParticipations({
        ...input,
        tx: inTransaction(tx),
      }),
    );
    commitA();

    const [rowsA, rowsB] = await Promise.all([leaderA, leaderB]);
    expect(rowsA).toEqual([]);
    expect(rowsB).toEqual([]);
    const stored = await schedulingTestDb
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, unplanned.id));
    expect(stored).toEqual([]);
  });
});
