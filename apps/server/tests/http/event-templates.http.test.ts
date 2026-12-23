import {
  assignment,
  event,
  eventTemplate,
  eventTimeBlock,
  shift,
  shiftRequirement,
  templatePrecedence,
  templateTimeBlock,
  usuallyServes,
  usualSetup,
} from '@church/db';
import { fromDate, parseTimeOfDay } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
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
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbEventTemplateManager } from '@/modules/core/application/db-event-template-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DuplicateTemplateBlockLabelError } from '@/modules/core/domain/errors/duplicate-template-block-label';
import type { Recurrence } from '@/modules/core/domain/recurrence';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildAssignment,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { insertChurchAddress } from '@/tests/test-support/church-address';
import { ChurchAdminControllers } from '@/tests/test-support/church-admin-controllers';
import { churchMembershipFact } from '@/tests/test-support/church-membership-fact';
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

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Real manager, repository and AuthorityService decision; only the session and
  // the actor lookup are seams.
  const controller = new ChurchAdminControllers({
    sessionGateway: testSessionGateway(),
    cycleManager: {} as never,
    eventTemplateManager: new DbEventTemplateManager({
      templateRepository: new DrizzleEventTemplateRepository({
        db: schedulingTestDb,
      }),
      precedenceRepository: new DrizzleTemplatePrecedenceRepository({
        db: schedulingTestDb,
      }),
      unitOfWork: new DrizzleUnitOfWork({ db: schedulingTestDb }),
    }),
    planningEventManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    usualSetupManager: {} as never,
    setupProgressManager: {} as never,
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
  await resetSchedulingPhase3Db();
});

/** `leader` and `volunteer` are plain Church Members with that Ministry Membership. */
type Persona = 'admin' | 'member' | 'leader' | 'volunteer';

interface SignInInput {
  persona?: Persona;
}

/** A signed-in actor of Church A; a ChurchAdmin has no Volunteer profile. */
async function signIn({ persona = 'admin' }: SignInInput = {}) {
  const seed = await seedSchedulingPhase3Base();
  const churchId = ChurchId.from(seed.churchAId);
  const userId = UserId.from(seed.adminUserId);
  const ministryAccessLevel =
    persona === 'leader' || persona === 'volunteer' ? persona : null;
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
    userId,
    activeChurchId: churchId,
    volunteerId: ministryAccessLevel
      ? VolunteerId.from(seed.adminVolunteerId)
      : null,
    churchMembership: churchMembershipFact({
      churchId,
      memberId: 'member_1',
      accessRoles: persona === 'admin' ? ['admin'] : [],
      modulesOn: ['scheduling'],
    }),
    ministryMemberships: ministryAccessLevel
      ? [
          {
            churchId,
            ministryId: MinistryId.from(seed.ministryAId),
            accessLevel: ministryAccessLevel,
            qualifiedRoleIds: [],
          },
        ]
      : [],
  });
  return seed;
}

interface BlockBody {
  label: string;
  startTime: string;
  endTime: string;
  id?: string;
  isPublic?: boolean;
  place?: string;
  placeAddressId?: string | null;
}

interface TemplateBody {
  name: string;
  recurrence: Recurrence;
  blocks: BlockBody[];
}

const welcome: BlockBody = {
  label: 'Welcome',
  startTime: '09:00',
  endTime: '10:00',
};

function body(overrides: Partial<TemplateBody> = {}): TemplateBody {
  return {
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [welcome],
    ...overrides,
  };
}

function post(payload: unknown) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/admin/event-templates',
    payload: payload as never,
  });
}

function patch(input: { templateId: string; payload: unknown }) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/admin/event-templates/${input.templateId}`,
    payload: input.payload as never,
  });
}

function list() {
  return app.inject({ method: 'GET', url: '/api/v1/admin/event-templates' });
}

async function storedTemplateCount() {
  return (await schedulingTestDb.select().from(eventTemplate)).length;
}

describe('POST /event-templates', () => {
  it('creates a template for a ChurchAdmin without a Volunteer profile, deriving trimmed, start-ordered blocks and accepting overlap, overnight and a shared weekday', async () => {
    await signIn();

    const res = await post(
      body({
        name: '  Vigil ',
        recurrence: { kind: 'weekly', weekdays: [5] },
        blocks: [
          { label: 'Late', startTime: '23:30', endTime: '02:00' },
          { label: ' Tie B ', startTime: '09:15', endTime: '11:00' },
          { label: 'Tie A', startTime: '09:15', endTime: '10:00' },
        ],
      }),
    );

    expect(res.statusCode).toBe(201);
    const created = res.json();
    expect(created.name).toBe('Vigil');
    expect(
      created.blocks.map(
        (block: { label: string; order: number }) =>
          `${block.order}:${block.label}`,
      ),
    ).toEqual(['0:Tie B', '1:Tie A', '2:Late']);
    expect(created.blocks[2].endTime).toBe('02:00');

    expect(
      (
        await post(
          body({
            name: 'Other',
            recurrence: { kind: 'weekly', weekdays: [5] },
            // Shares Friday without overlapping a Vigil block: no collision to answer.
            blocks: [{ label: 'Noon', startTime: '12:00', endTime: '13:00' }],
          }),
        )
      ).statusCode,
    ).toBe(201);
    const listed = (await list()).json();
    expect(listed.templates.map((t: { name: string }) => t.name)).toEqual([
      'Other',
      'Vigil',
    ]);
  });

  it.each([
    ['blank name', { name: '   ' }],
    ['name over 255 characters', { name: 'x'.repeat(256) }],
    ['no recurrence', { recurrence: undefined }],
    ['weekday 7', { recurrence: { kind: 'weekly', weekdays: [7] } }],
    ['fractional weekday', { recurrence: { kind: 'weekly', weekdays: [1.5] } }],
    [
      'weekly without weekdays',
      { recurrence: { kind: 'weekly', weekdays: [] } },
    ],
    [
      'monthly without entries',
      { recurrence: { kind: 'monthly', entries: [] } },
    ],
    [
      '6th weekday',
      {
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'nthWeekday', ordinal: 6, weekday: 0 }],
        },
      },
    ],
    [
      'day of month 32',
      {
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'dayOfMonth', day: 32 }],
        },
      },
    ],
    ['unknown recurrence kind', { recurrence: { kind: 'yearly' } }],
    ['no blocks', { blocks: [] }],
    ['blank label', { blocks: [{ ...welcome, label: ' ' }] }],
    [
      'label over 255 characters',
      { blocks: [{ ...welcome, label: 'x'.repeat(256) }] },
    ],
    ['clock value 25:00', { blocks: [{ ...welcome, startTime: '25:00' }] }],
    ['seconds precision', { blocks: [{ ...welcome, endTime: '10:00:30' }] }],
    [
      'client-assigned block id',
      { blocks: [{ ...welcome, id: '99999999-9999-4999-8999-999999999999' }] },
    ],
    ['caller-controlled order', { blocks: [{ ...welcome, order: 0 }] }],
  ])('refuses %s with 422 and writes nothing', async (_case, overrides) => {
    await signIn();

    const res = await post(body(overrides as Partial<TemplateBody>));

    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe('VALIDATION_ERROR');
    expect(await storedTemplateCount()).toBe(0);
  });

  it('stores weekly on several weekdays and a mixed monthly Recurrence and lists them', async () => {
    await signIn();
    const monthly: Recurrence = {
      kind: 'monthly',
      entries: [
        { kind: 'nthWeekday', ordinal: 1, weekday: 0 },
        { kind: 'nthWeekday', ordinal: 'last', weekday: 6 },
        { kind: 'dayOfMonth', day: 15 },
        { kind: 'lastDayOfMonth' },
      ],
    };

    const weekly = await post(
      body({
        name: 'Midweek',
        recurrence: { kind: 'weekly', weekdays: [3, 5] },
        blocks: [{ label: 'Evening', startTime: '19:00', endTime: '20:00' }],
      }),
    );
    const created = await post(body({ name: 'Monthly', recurrence: monthly }));

    expect(weekly.statusCode).toBe(201);
    expect(created.statusCode).toBe(201);
    expect(created.json().recurrence).toEqual(monthly);
    expect(
      (await list())
        .json()
        .templates.map((t: { name: string; recurrence: Recurrence }) => [
          t.name,
          t.recurrence,
        ]),
    ).toEqual([
      ['Midweek', { kind: 'weekly', weekdays: [3, 5] }],
      ['Monthly', monthly],
    ]);
  });

  it('refuses equal endpoints with 400 INVALID_TIME_RANGE', async () => {
    await signIn();

    const res = await post(
      body({ blocks: [{ ...welcome, startTime: '09:00', endTime: '09:00' }] }),
    );

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('INVALID_TIME_RANGE');
    expect(await storedTemplateCount()).toBe(0);
  });

  it('refuses case-insensitive duplicate block labels with the reason', async () => {
    await signIn();

    const res = await post(
      body({
        blocks: [
          welcome,
          { label: ' WELCOME', startTime: '10:00', endTime: '11:00' },
        ],
      }),
    );

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason: 'DUPLICATE_TEMPLATE_BLOCK_LABEL',
    });
    expect(await storedTemplateCount()).toBe(0);
  });

  it('refuses a case-insensitive duplicate name within the Church but allows it in another Church', async () => {
    const seed = await signIn();
    await buildEventTemplate({
      db: schedulingTestDb,
      churchId: seed.churchBId,
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [],
    });
    expect((await post(body({ name: 'Sunday' }))).statusCode).toBe(201);

    const res = await post(body({ name: 'SUNDAY' }));

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason: 'DUPLICATE_TEMPLATE_NAME',
    });
    expect(await storedTemplateCount()).toBe(2);
  });

  it('lets exactly one of two simultaneous writes of the same name win, with no raw database error', async () => {
    await signIn();

    const results = await Promise.all([
      post(body({ name: 'Race' })),
      post(body({ name: 'race' })),
    ]);

    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 422]);
    const refused = results.find((r) => r.statusCode === 422);
    expect(refused?.json().reason).toBe('DUPLICATE_TEMPLATE_NAME');
    expect(await storedTemplateCount()).toBe(1);
  });

  it('rolls the template back when its blocks cannot be stored and hides the database error', async () => {
    await signIn();

    // NUL passes request validation but PostgreSQL rejects it on the block insert.
    const res = await post(
      body({ blocks: [{ ...welcome, label: 'Bad\u0000label' }] }),
    );

    expect(res.statusCode).toBe(500);
    expect(res.json().error).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(res.json())).not.toMatch(/invalid byte|postgres/i);
    expect(await storedTemplateCount()).toBe(0);
    expect(
      await schedulingTestDb.select().from(templateTimeBlock),
    ).toHaveLength(0);
  });
});

describe('TemplateTimeBlock Publico and place', () => {
  const sermon: BlockBody = {
    label: 'Sermon',
    startTime: '10:00',
    endTime: '11:00',
  };

  it('defaults to private with no place, and keeps a private block beside a public one', async () => {
    await signIn();

    const res = await post(
      body({
        blocks: [welcome, { ...sermon, isPublic: true, place: '  Main hall ' }],
      }),
    );

    expect(res.statusCode).toBe(201);
    const [first, second] = res.json().blocks;
    expect(first).toMatchObject({ isPublic: false, place: null });
    expect(second).toMatchObject({ isPublic: true, place: 'Main hall' });
    const detail = await getDetail(res.json().id);
    expect(
      detail.json().blocks.map(({ isPublic }: BlockBody) => isPublic),
    ).toEqual([false, true]);
  });

  it('says in the list how many public blocks each template has', async () => {
    await signIn();
    await post(
      body({
        name: 'With public',
        blocks: [welcome, { ...sermon, isPublic: true }],
      }),
    );
    await post(
      body({
        name: 'Private only',
        recurrence: { kind: 'weekly', weekdays: [1] },
        blocks: [welcome],
      }),
    );

    const listed = (await list()).json().templates;

    expect(
      Object.fromEntries(
        listed.map((t: { name: string; publicBlockCount: number }) => [
          t.name,
          t.publicBlockCount,
        ]),
      ),
    ).toEqual({ 'With public': 1, 'Private only': 0 });
  });

  it('stores an empty place as no place and refuses a place over 120 characters', async () => {
    await signIn();

    const empty = await post(body({ blocks: [{ ...welcome, place: '   ' }] }));
    const long = await post(
      body({ blocks: [{ ...welcome, place: 'x'.repeat(121) }] }),
    );

    expect(empty.statusCode).toBe(201);
    expect(empty.json().blocks[0].place).toBeNull();
    expect(long.statusCode).toBe(422);
  });

  it('updates both fields in place on edit', async () => {
    await signIn();
    const created = (await post(body())).json();
    const [block] = created.blocks;

    const res = await patch({
      templateId: created.id,
      payload: body({
        blocks: [{ ...welcome, id: block.id, isPublic: true, place: 'Lobby' }],
      }),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().blocks[0]).toMatchObject({
      id: block.id,
      isPublic: true,
      place: 'Lobby',
    });
  });

  it('takes a Church Address of the same Church as the place, and moves between address, free text and nothing on edit', async () => {
    const seed = await signIn();
    const addressId = await insertChurchAddress({
      db: schedulingTestDb,
      churchId: seed.churchAId,
    });

    const created = await post(
      body({ blocks: [{ ...welcome, placeAddressId: addressId }] }),
    );

    expect(created.statusCode).toBe(201);
    expect(created.json().blocks[0]).toMatchObject({
      place: null,
      placeAddressId: addressId,
    });
    const [block] = created.json().blocks;
    const toText = await patch({
      templateId: created.json().id,
      payload: body({ blocks: [{ ...welcome, id: block.id, place: 'Lobby' }] }),
    });
    expect(toText.json().blocks[0]).toMatchObject({
      place: 'Lobby',
      placeAddressId: null,
    });
    const toNothing = await patch({
      templateId: created.json().id,
      payload: body({ blocks: [{ ...welcome, id: block.id }] }),
    });
    expect(toNothing.json().blocks[0]).toMatchObject({
      place: null,
      placeAddressId: null,
    });
  });

  it("refuses another Church's address and a place given both ways, writing nothing", async () => {
    const seed = await signIn();
    const foreign = await insertChurchAddress({
      db: schedulingTestDb,
      churchId: seed.churchBId,
    });
    const own = await insertChurchAddress({
      db: schedulingTestDb,
      churchId: seed.churchAId,
    });

    const foreignRes = await post(
      body({ blocks: [{ ...welcome, placeAddressId: foreign }] }),
    );
    const both = await post(
      body({ blocks: [{ ...welcome, place: 'Lobby', placeAddressId: own }] }),
    );

    expect(foreignRes.statusCode).toBe(422);
    expect(foreignRes.json()).toMatchObject({
      error: 'VALIDATION_ERROR',
      reason: 'PLACE_ADDRESS_NOT_FOUND',
    });
    expect(both.statusCode).toBe(422);
    expect(both.json().error).toBe('VALIDATION_ERROR');
    expect(await storedTemplateCount()).toBe(0);
  });

  it.each([
    'member',
    'leader',
    'volunteer',
  ] as const)('refuses %s sending Publico or place with 403 and writes nothing', async (persona) => {
    await signIn({ persona });

    const res = await post(
      body({ blocks: [{ ...welcome, isPublic: true, place: 'Lobby' }] }),
    );

    expect(res.statusCode).toBe(403);
    expect(await storedTemplateCount()).toBe(0);
  });
});

describe('PATCH /event-templates/:templateId name rules', () => {
  it('allows an unchanged name and refuses a name taken in the Church, ignoring case', async () => {
    const seed = await signIn();
    const first = (await post(body({ name: 'First' }))).json();
    await post(
      body({ name: 'Second', recurrence: { kind: 'weekly', weekdays: [1] } }),
    );

    const unchanged = await patch({
      templateId: first.id,
      payload: body({
        name: 'First',
        blocks: [{ ...welcome, id: first.blocks[0].id }],
      }),
    });
    expect(unchanged.statusCode).toBe(200);

    const conflict = await patch({
      templateId: first.id,
      payload: body({ name: 'second' }),
    });
    expect(conflict.statusCode).toBe(422);
    expect(conflict.json().reason).toBe('DUPLICATE_TEMPLATE_NAME');
    const [stored] = await schedulingTestDb
      .select()
      .from(eventTemplate)
      .where(eq(eventTemplate.id, first.id));
    expect(stored?.name).toBe('First');
    expect(stored?.churchId).toBe(seed.churchAId);
  });
});

const ids = {
  template: '66666666-6666-4666-8666-666666666601',
  sibling: '66666666-6666-4666-8666-666666666602',
  foreign: '66666666-6666-4666-8666-666666666603',
  welcome: '77777777-7777-4777-8777-777777777701',
  worship: '77777777-7777-4777-8777-777777777702',
  vigil: '77777777-7777-4777-8777-777777777703',
  siblingBlock: '77777777-7777-4777-8777-777777777704',
  foreignBlock: '77777777-7777-4777-8777-777777777705',
  ministryTwo: '33333333-3333-4333-8333-333333333341',
  ministryThree: '33333333-3333-4333-8333-333333333342',
};

const clock = (value: string) => parseTimeOfDay({ value });

const manualSplit = {
  kind: 'manual' as const,
  spans: [
    { label: 'Early', startTime: '09:00', endTime: '09:30' },
    { label: 'Late', startTime: '09:30', endTime: '10:00' },
  ],
};

interface EditGraph {
  seed: Awaited<ReturnType<typeof signIn>>;
  sectorId: string;
  roleId: string;
}

/**
 * Template with Welcome, Worship and an overnight Vigil; Ministry A uses
 * Welcome and Vigil, Ministry 2 Vigil (serves: false), Ministry 3 Worship.
 * A sibling and a foreign-Church template, and generated Draft/Open Events
 * staffed from Vigil.
 */
async function seedEditGraph(): Promise<EditGraph> {
  const seed = await signIn();
  const db = schedulingTestDb;
  const churchId = seed.churchAId;
  await buildEventTemplate({
    db,
    churchId,
    id: ids.template,
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        id: ids.welcome,
        label: 'Welcome',
        startTime: clock('09:00'),
        endTime: clock('10:00'),
      },
      {
        id: ids.worship,
        label: 'Worship',
        startTime: clock('10:00'),
        endTime: clock('11:00'),
      },
      {
        id: ids.vigil,
        label: 'Vigil',
        startTime: clock('22:00'),
        endTime: clock('01:00'),
      },
    ],
  });
  await buildEventTemplate({
    db,
    churchId,
    id: ids.sibling,
    name: 'Wednesday',
    recurrence: { kind: 'weekly', weekdays: [3] },
    blocks: [
      {
        id: ids.siblingBlock,
        label: 'Prayer',
        startTime: clock('19:00'),
        endTime: clock('20:00'),
      },
    ],
  });
  await buildEventTemplate({
    db,
    churchId: seed.churchBId,
    id: ids.foreign,
    name: 'Foreign',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        id: ids.foreignBlock,
        label: 'Welcome',
        startTime: clock('09:00'),
        endTime: clock('10:00'),
      },
    ],
  });
  for (const [id, name] of [
    [ids.ministryTwo, 'Ministry Two'],
    [ids.ministryThree, 'Ministry Three'],
  ] as const) {
    await buildMinistry({ db, churchId, id, name });
  }
  const sector = await buildSector({
    db,
    churchId,
    ministryId: seed.ministryAId,
    name: 'Door',
  });
  const role = await buildRole({
    db,
    churchId,
    ministryId: seed.ministryAId,
    name: 'Greeter',
  });
  const headcounts = [
    { shiftIndex: 0, sectorId: sector.id, roleId: role.id, peopleNeeded: 3 },
  ];
  const setups = [
    [seed.ministryAId, ids.welcome, true, manualSplit],
    [seed.ministryAId, ids.vigil, true, { kind: 'equal' as const, count: 2 }],
    [ids.ministryTwo, ids.vigil, false, { kind: 'equal' as const, count: 1 }],
    [
      ids.ministryThree,
      ids.worship,
      true,
      { kind: 'equal' as const, count: 1 },
    ],
  ] as const;
  for (const [ministryId, blockId, serves, shiftSplit] of setups) {
    await buildUsualSetup({
      db,
      churchId,
      ministryId,
      sourceTemplateTimeBlockId: blockId,
      id: crypto.randomUUID(),
      serves,
      shiftSplit,
      headcounts,
    });
  }
  for (const [state, month] of [
    ['draft', 11],
    ['open', 10],
  ] as const) {
    const cycle = await createSchedulingPhase3Cycle({
      churchId,
      name: `Cycle ${state}`,
      startDate: new Date(Date.UTC(2026, month - 1, 1)),
      endDate: new Date(Date.UTC(2026, month - 1, 28)),
      state,
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      sourceTemplateId: ids.template,
      sourceTemplateTimeBlockId: ids.vigil,
      title: `Generated ${state}`,
      start: new Date('2026-11-08T01:00:00Z'),
      end: new Date('2026-11-08T04:00:00Z'),
    });
    const generatedShift = await buildShift({
      db,
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });
    const requirement = await buildShiftRequirement({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: generatedShift.id,
      roleId: role.id,
      sectorId: sector.id,
      peopleNeeded: 2,
    });
    await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: generatedShift.id,
      volunteerId: seed.adminVolunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
  }
  return { seed, sectorId: sector.id, roleId: role.id };
}

function getDetail(templateId: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/admin/event-templates/${templateId}`,
  });
}

function getUsage(templateId: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/admin/event-templates/${templateId}/usage`,
  });
}

async function setupRows() {
  return schedulingTestDb
    .select({
      ministryId: usuallyServes.ministryId,
      sourceTemplateTimeBlockId: usuallyServes.templateTimeBlockId,
      serves: usuallyServes.serves,
      shiftSplit: usualSetup.shiftSplit,
      headcounts: usualSetup.headcounts,
    })
    .from(usuallyServes)
    .leftJoin(
      usualSetup,
      and(
        eq(usualSetup.ministryId, usuallyServes.ministryId),
        eq(
          usualSetup.sourceTemplateTimeBlockId,
          usuallyServes.templateTimeBlockId,
        ),
      ),
    );
}

async function blockRows() {
  return (
    await schedulingTestDb
      .select()
      .from(templateTimeBlock)
      .orderBy(templateTimeBlock.templateId, templateTimeBlock.order)
  ).map(({ id, templateId, label, startTime, endTime, order }) => ({
    id,
    templateId,
    label,
    startTime,
    endTime,
    order,
  }));
}

async function storedState() {
  return {
    templates: await schedulingTestDb
      .select()
      .from(eventTemplate)
      .orderBy(eventTemplate.id),
    blocks: await blockRows(),
    setups: await setupRows(),
    eventTimeBlocks: await schedulingTestDb.select().from(eventTimeBlock),
  };
}

describe('GET /event-templates/:templateId', () => {
  it('returns the scoped template with its ordered blocks', async () => {
    await seedEditGraph();

    const res = await getDetail(ids.template);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: ids.template,
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        { id: ids.welcome, order: 0, startTime: '09:00', endTime: '10:00' },
        { id: ids.worship, order: 1 },
        { id: ids.vigil, order: 2, endTime: '01:00' },
      ],
    });
  });

  it.each([
    ['another Church', ids.foreign],
    ['a missing id', '99999999-9999-4999-8999-999999999999'],
  ])('answers 404 NOT_FOUND for %s, alike for detail and usage', async (_case, templateId) => {
    await seedEditGraph();

    for (const res of [
      await getDetail(templateId),
      await getUsage(templateId),
    ]) {
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('NOT_FOUND');
    }
  });

  it('answers 422 for a malformed id, alike for detail and usage', async () => {
    await seedEditGraph();

    for (const res of [
      await getDetail('not-a-uuid'),
      await getUsage('not-a-uuid'),
    ]) {
      expect(res.statusCode).toBe(422);
    }
  });
});

describe('GET /event-templates/:templateId/usage', () => {
  it('counts distinct Ministries per block, including serves:false and zeros, and their union for the template', async () => {
    await seedEditGraph();

    const usage = (await getUsage(ids.template)).json();

    expect(usage).toEqual({
      templateId: ids.template,
      ministryCount: 3,
      blocks: [
        { blockId: ids.welcome, ministryCount: 1 },
        { blockId: ids.worship, ministryCount: 1 },
        { blockId: ids.vigil, ministryCount: 2 },
      ],
    });
    expect((await getUsage(ids.sibling)).json()).toEqual({
      templateId: ids.sibling,
      ministryCount: 0,
      blocks: [{ blockId: ids.siblingBlock, ministryCount: 0 }],
    });
  });
});

describe('PATCH /event-templates/:templateId identity', () => {
  it('keeps retained ids and Usual setup through rename, a weekly-to-monthly Recurrence, retime, reorder and a label swap, adds new ids and removes only omitted blocks and their setup', async () => {
    await seedEditGraph();
    const before = await storedState();

    const res = await patch({
      templateId: ids.template,
      payload: {
        name: 'Sunday renamed',
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
        },
        blocks: [
          // Welcome and Worship swap labels and move after a new early block.
          {
            id: ids.welcome,
            label: 'Worship',
            startTime: '12:00',
            endTime: '13:00',
          },
          {
            id: ids.worship,
            label: 'Welcome',
            startTime: '10:00',
            endTime: '11:30',
          },
          { label: 'Doors', startTime: '08:00', endTime: '09:00' },
        ],
      },
    });

    expect(res.statusCode).toBe(200);
    const saved = res.json();
    expect(saved).toMatchObject({
      name: 'Sunday renamed',
      recurrence: {
        kind: 'monthly',
        entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
      },
    });
    expect(
      saved.blocks.map(
        (b: { label: string; order: number }) => `${b.order}:${b.label}`,
      ),
    ).toEqual(['0:Doors', '1:Welcome', '2:Worship']);
    const [doors, worshipRow, welcomeRow] = saved.blocks;
    expect(worshipRow.id).toBe(ids.worship);
    expect(welcomeRow.id).toBe(ids.welcome);
    expect(Object.values(ids)).not.toContain(doors.id);

    const after = await storedState();
    // Retained setup is untouched; only the omitted Vigil's entries are gone.
    expect(after.setups).toEqual(
      before.setups.filter(
        (row) => row.sourceTemplateTimeBlockId !== ids.vigil,
      ),
    );
    expect(
      after.setups.some((row) => row.sourceTemplateTimeBlockId === doors.id),
    ).toBe(false);
    // Sibling and foreign templates keep their blocks.
    expect(after.blocks.filter((b) => b.templateId !== ids.template)).toEqual(
      before.blocks.filter((b) => b.templateId !== ids.template),
    );
    // Generated data stays; only the removed block's source link is cleared.
    expect(after.eventTimeBlocks).toHaveLength(2);
    expect(
      after.eventTimeBlocks.map((b) => b.sourceTemplateTimeBlockId),
    ).toEqual([null, null]);
    expect(
      after.eventTimeBlocks.map(
        ({ sourceTemplateTimeBlockId: _, ...rest }) => rest,
      ),
    ).toEqual(
      before.eventTimeBlocks.map(
        ({ sourceTemplateTimeBlockId: _, ...rest }) => rest,
      ),
    );
    const events = await schedulingTestDb.select().from(event);
    expect(events.map((e) => e.sourceTemplateId)).toEqual([
      ids.template,
      ids.template,
    ]);
    expect(await schedulingTestDb.select().from(shift)).toHaveLength(2);
    expect(await schedulingTestDb.select().from(shiftRequirement)).toHaveLength(
      2,
    );
    expect(await schedulingTestDb.select().from(assignment)).toHaveLength(2);

    expect((await getUsage(ids.template)).json()).toEqual({
      templateId: ids.template,
      ministryCount: 2,
      blocks: [
        { blockId: doors.id, ministryCount: 0 },
        { blockId: ids.worship, ministryCount: 1 },
        { blockId: ids.welcome, ministryCount: 1 },
      ],
    });
  });

  it('refuses repeated supplied ids with 422 VALIDATION_ERROR and writes nothing', async () => {
    await seedEditGraph();
    const before = await storedState();

    const res = await patch({
      templateId: ids.template,
      payload: body({
        blocks: [
          { ...welcome, id: ids.welcome },
          {
            label: 'Again',
            startTime: '11:00',
            endTime: '12:00',
            id: ids.welcome.toUpperCase(),
          },
        ],
      }),
    });

    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe('VALIDATION_ERROR');
    expect(await storedState()).toEqual(before);
  });

  it.each([
    ['a stale id', '99999999-9999-4999-8999-999999999999'],
    ['another template block id', ids.siblingBlock],
    ['another Church block id', ids.foreignBlock],
  ])('refuses %s with the same 404 NOT_FOUND and writes nothing', async (_case, blockId) => {
    await seedEditGraph();
    const before = await storedState();

    const res = await patch({
      templateId: ids.template,
      payload: body({ name: 'Changed', blocks: [{ ...welcome, id: blockId }] }),
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe('NOT_FOUND');
    expect(await storedState()).toEqual(before);
  });

  it('answers 404 for a foreign-Church template and leaves it untouched', async () => {
    await seedEditGraph();
    const before = await storedState();

    const res = await patch({
      templateId: ids.foreign,
      payload: body({ blocks: [{ ...welcome, id: ids.foreignBlock }] }),
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe('NOT_FOUND');
    expect(await storedState()).toEqual(before);
  });

  it('rolls back the parent, removals and cascaded setup when a later block write fails', async () => {
    await seedEditGraph();
    const before = await storedState();

    // NUL passes request validation but PostgreSQL rejects the block update.
    const res = await patch({
      templateId: ids.template,
      payload: body({
        name: 'Never stored',
        blocks: [{ ...welcome, id: ids.welcome, label: 'Bad\u0000label' }],
      }),
    });

    expect(res.statusCode).toBe(500);
    expect(await storedState()).toEqual(before);
  });

  it('serializes concurrent edits so each applies a whole validated state and labels stay unique', async () => {
    await seedEditGraph();
    const keep = [
      { ...welcome, id: ids.welcome },
      {
        label: 'Worship',
        startTime: '10:00',
        endTime: '11:00',
        id: ids.worship,
      },
      { label: 'Vigil', startTime: '22:00', endTime: '01:00', id: ids.vigil },
    ];

    const results = await Promise.all([
      patch({
        templateId: ids.template,
        payload: body({
          blocks: [
            ...keep,
            { label: 'Extra', startTime: '12:00', endTime: '13:00' },
          ],
        }),
      }),
      patch({
        templateId: ids.template,
        payload: body({
          blocks: [
            ...keep,
            { label: 'EXTRA', startTime: '14:00', endTime: '15:00' },
          ],
        }),
      }),
    ]);

    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    const labels = (await blockRows())
      .filter((b) => b.templateId === ids.template)
      .map((b) => b.label.toLowerCase());
    expect(labels).toHaveLength(4);
    expect(new Set(labels).size).toBe(4);
  });

  it('refuses a duplicate label from a writer that skips the manager with the domain reason, via the database index', async () => {
    const graph = await seedEditGraph();
    const before = await storedState();
    const repository = new DrizzleEventTemplateRepository({
      db: schedulingTestDb,
    });
    const unitOfWork = new DrizzleUnitOfWork({ db: schedulingTestDb });
    const desired = (label: string, order: number) => ({
      label,
      startTime: `1${order}:00`,
      endTime: `1${order}:30`,
      order,
    });

    await expect(
      unitOfWork.run((tx) =>
        repository.update({
          churchId: ChurchId.from(graph.seed.churchAId),
          templateId: EventTemplateId.from(ids.template),
          name: 'Sunday',
          recurrence: { kind: 'weekly', weekdays: [0] },
          blocks: [desired('Same', 0), desired('SAME', 1)],
          tx,
        }),
      ),
    ).rejects.toThrow(DuplicateTemplateBlockLabelError);
    await expect(
      unitOfWork.run((tx) =>
        repository.create({
          churchId: ChurchId.from(graph.seed.churchAId),
          name: 'Bypass',
          recurrence: { kind: 'weekly', weekdays: [1] },
          blocks: [desired('Same', 0), desired('same', 1)],
          tx,
        }),
      ),
    ).rejects.toThrow(DuplicateTemplateBlockLabelError);
    expect(await storedState()).toEqual(before);
  });
});

function del(templateId: string) {
  return app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/event-templates/${templateId}`,
  });
}

describe('DELETE /event-templates/:templateId', () => {
  it('removes the template, blocks and their Usual setup, clears generated source links and keeps staffing and other data', async () => {
    await seedEditGraph();
    const countOf = async (
      table: typeof shift | typeof shiftRequirement | typeof assignment,
    ) => (await schedulingTestDb.select().from(table)).length;
    const before = {
      events: await schedulingTestDb.select().from(event),
      etbs: await schedulingTestDb.select().from(eventTimeBlock),
      shifts: await countOf(shift),
      requirements: await countOf(shiftRequirement),
      assignments: await countOf(assignment),
    };
    expect(before.events.some((e) => e.sourceTemplateId === ids.template)).toBe(
      true,
    );

    const res = await del(ids.template);

    expect(res.statusCode).toBe(204);
    const templates = await schedulingTestDb.select().from(eventTemplate);
    expect(templates.map((t) => t.id).sort()).toEqual(
      [ids.sibling, ids.foreign].sort(),
    );
    expect((await blockRows()).map((b) => b.id).sort()).toEqual(
      [ids.siblingBlock, ids.foreignBlock].sort(),
    );
    expect(await setupRows()).toEqual([]);
    const events = await schedulingTestDb.select().from(event);
    expect(events).toHaveLength(before.events.length);
    expect(events.every((e) => e.sourceTemplateId === null)).toBe(true);
    const etbs = await schedulingTestDb.select().from(eventTimeBlock);
    expect(etbs).toHaveLength(before.etbs.length);
    expect(etbs.every((b) => b.sourceTemplateTimeBlockId === null)).toBe(true);
    expect(
      etbs.map(({ sourceTemplateTimeBlockId: _s, ...rest }) => rest),
    ).toEqual(
      before.etbs.map(({ sourceTemplateTimeBlockId: _s, ...rest }) => rest),
    );
    expect(await countOf(shift)).toBe(before.shifts);
    expect(await countOf(shiftRequirement)).toBe(before.requirements);
    expect(await countOf(assignment)).toBe(before.assignments);
  });

  it('answers the same 404 for a missing and foreign-Church target, 422 for a malformed one, and changes nothing', async () => {
    await seedEditGraph();
    const before = await storedState();

    const responses = await Promise.all(
      [crypto.randomUUID(), ids.foreign].map(del),
    );
    const malformed = await del('not-a-uuid');

    for (const res of responses) {
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('NOT_FOUND');
    }
    expect(malformed.statusCode).toBe(422);
    expect(new Set(responses.map((r) => r.json().message)).size).toBe(1);
    expect(await storedState()).toEqual(before);
  });
});

describe('GET /event-templates and authorization', () => {
  it('lists the Active Church templates alphabetically, ignoring case, without foreign templates', async () => {
    const seed = await signIn();
    for (const name of ['banana', 'Cherry', 'Apple']) {
      await buildEventTemplate({
        db: schedulingTestDb,
        churchId: seed.churchAId,
        name,
        recurrence: { kind: 'weekly', weekdays: [1] },
        blocks: [],
      });
    }
    await buildEventTemplate({
      db: schedulingTestDb,
      churchId: seed.churchBId,
      name: 'Foreign',
      recurrence: { kind: 'weekly', weekdays: [1] },
      blocks: [],
    });

    const res = await list();

    expect(res.statusCode).toBe(200);
    expect(
      res.json().templates.map((template: { name: string }) => template.name),
    ).toEqual(['Apple', 'banana', 'Cherry']);
  });

  it('answers 401 without a session on every endpoint', async () => {
    mockGetSession.mockResolvedValue(null as never);

    expect((await list()).statusCode).toBe(401);
    expect((await post(body())).statusCode).toBe(401);
    expect((await getDetail(ids.template)).statusCode).toBe(401);
    expect((await getUsage(ids.template)).statusCode).toBe(401);
    expect(
      (await patch({ templateId: ids.template, payload: body() })).statusCode,
    ).toBe(401);
    expect((await del(ids.template)).statusCode).toBe(401);
    expect((await listPrecedences(ids.template)).statusCode).toBe(401);
    expect(
      (
        await putPrecedence({
          templateId: ids.template,
          otherTemplateId: ids.sibling,
          answer: 'both',
        })
      ).statusCode,
    ).toBe(401);
  });

  it.each([
    'member',
    'leader',
    'volunteer',
  ] as const)('answers 403 to a signed-in %s without ChurchAdmin authority and writes nothing', async (persona) => {
    await signIn({ persona });

    expect((await list()).statusCode).toBe(403);
    expect((await post(body())).statusCode).toBe(403);
    expect((await getDetail(ids.template)).statusCode).toBe(403);
    expect((await getUsage(ids.template)).statusCode).toBe(403);
    expect((await del(ids.template)).statusCode).toBe(403);
    expect(
      (await patch({ templateId: ids.template, payload: body() })).statusCode,
    ).toBe(403);
    expect(await storedTemplateCount()).toBe(0);
  });
});

function listPrecedences(templateId: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/admin/event-templates/${templateId}/precedences`,
  });
}

function putPrecedence(input: {
  templateId: string;
  otherTemplateId: string;
  answer: string;
}) {
  return app.inject({
    method: 'PUT',
    url: `/api/v1/admin/event-templates/${input.templateId}/precedences/${input.otherTemplateId}`,
    payload: { answer: input.answer },
  });
}

/** 1st Sunday and the 15th: collides with Sunday (09:30) and Wednesday (19:30 on a Wednesday 15th). */
function santaCeia(overrides: Record<string, unknown> = {}) {
  return {
    ...body({
      name: 'Santa Ceia',
      recurrence: {
        kind: 'monthly',
        entries: [
          { kind: 'nthWeekday', ordinal: 1, weekday: 0 },
          { kind: 'dayOfMonth', day: 15 },
        ],
      },
      blocks: [
        { label: 'Ceia', startTime: '09:30', endTime: '10:30' },
        { label: 'Noite', startTime: '19:30', endTime: '20:30' },
      ],
    }),
    ...overrides,
  };
}

async function createAnsweredSantaCeia() {
  const res = await post(
    santaCeia({
      precedences: [
        { otherTemplateId: ids.template, answer: 'thisWins' },
        { otherTemplateId: ids.sibling, answer: 'both' },
      ],
    }),
  );
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string };
}

async function precedenceRows() {
  return schedulingTestDb.select().from(templatePrecedence);
}

describe('Template Precedence', () => {
  it('returns the unanswered colliding pairs by name and saves nothing until every pair is answered, then stores the answers', async () => {
    const { seed } = await seedEditGraph();

    const unanswered = await post(santaCeia());

    expect(unanswered.statusCode).toBe(409);
    expect(unanswered.json()).toEqual({
      error: 'UNANSWERED_TEMPLATE_COLLISIONS',
      message: expect.any(String),
      collisions: [
        { templateId: ids.template, name: 'Sunday' },
        { templateId: ids.sibling, name: 'Wednesday' },
      ],
    });
    expect(await storedTemplateCount()).toBe(3);

    const partial = await post(
      santaCeia({
        precedences: [{ otherTemplateId: ids.template, answer: 'thisWins' }],
      }),
    );
    expect(partial.statusCode).toBe(409);
    expect(partial.json().collisions).toEqual([
      { templateId: ids.sibling, name: 'Wednesday' },
    ]);
    expect(await storedTemplateCount()).toBe(3);
    expect(await precedenceRows()).toEqual([]);

    const created = await createAnsweredSantaCeia();

    expect((await listPrecedences(created.id)).json()).toEqual({
      precedences: [
        {
          otherTemplateId: ids.template,
          otherTemplateName: 'Sunday',
          answer: 'thisWins',
        },
        {
          otherTemplateId: ids.sibling,
          otherTemplateName: 'Wednesday',
          answer: 'both',
        },
      ],
    });
    expect((await listPrecedences(ids.template)).json()).toEqual({
      precedences: [
        {
          otherTemplateId: created.id,
          otherTemplateName: 'Santa Ceia',
          answer: 'otherWins',
        },
      ],
    });
    const rows = await precedenceRows();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.churchId === seed.churchAId)).toBe(true);
  });

  it('never re-asks a stored answer and asks an edit only about its new pairs', async () => {
    await seedEditGraph();
    const created = await createAnsweredSantaCeia();
    const youth = await post(
      body({
        name: 'Youth',
        recurrence: { kind: 'weekly', weekdays: [6] },
        blocks: [{ label: 'Youth', startTime: '18:00', endTime: '19:00' }],
      }),
    );
    expect(youth.statusCode).toBe(201);

    const resaved = await patch({
      templateId: created.id,
      payload: santaCeia(),
    });
    expect(resaved.statusCode).toBe(200);

    const withYouthOverlap = santaCeia({
      blocks: [
        { label: 'Ceia', startTime: '09:30', endTime: '10:30' },
        { label: 'Jovens', startTime: '18:30', endTime: '20:30' },
      ],
    });
    const edited = await patch({
      templateId: created.id,
      payload: withYouthOverlap,
    });
    expect(edited.statusCode).toBe(409);
    expect(edited.json().collisions).toEqual([
      { templateId: youth.json().id, name: 'Youth' },
    ]);
    expect(
      (await getDetail(created.id))
        .json()
        .blocks.map((block: BlockBody) => block.label),
    ).toEqual(['Ceia', 'Noite']);

    const answered = await patch({
      templateId: created.id,
      payload: {
        ...withYouthOverlap,
        precedences: [
          { otherTemplateId: youth.json().id, answer: 'otherWins' },
        ],
      },
    });
    expect(answered.statusCode).toBe(200);
    expect(
      (await listPrecedences(created.id))
        .json()
        .precedences.map(
          (precedence: { otherTemplateName: string; answer: string }) => [
            precedence.otherTemplateName,
            precedence.answer,
          ],
        ),
    ).toEqual([
      ['Sunday', 'thisWins'],
      ['Wednesday', 'both'],
      ['Youth', 'otherWins'],
    ]);
  });

  it('changes one stored precedence without editing either template, and 404s a pair with no answer or another Church', async () => {
    await seedEditGraph();
    const created = await createAnsweredSantaCeia();
    const before = (await getDetail(ids.template)).json();

    const changed = await putPrecedence({
      templateId: ids.template,
      otherTemplateId: created.id,
      answer: 'thisWins',
    });

    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toEqual({
      otherTemplateId: created.id,
      otherTemplateName: 'Santa Ceia',
      answer: 'thisWins',
    });
    expect((await listPrecedences(created.id)).json().precedences[0]).toEqual({
      otherTemplateId: ids.template,
      otherTemplateName: 'Sunday',
      answer: 'otherWins',
    });
    expect((await getDetail(ids.template)).json()).toEqual(before);

    for (const [templateId, otherTemplateId] of [
      [ids.template, ids.sibling],
      [ids.foreign, created.id],
      [created.id, ids.foreign],
    ] as const) {
      expect(
        (await putPrecedence({ templateId, otherTemplateId, answer: 'both' }))
          .statusCode,
      ).toBe(404);
    }
    expect(
      (
        await putPrecedence({
          templateId: created.id,
          otherTemplateId: 'not-a-uuid',
          answer: 'both',
        })
      ).statusCode,
    ).toBe(422);
    expect((await listPrecedences(ids.foreign)).statusCode).toBe(404);
    expect(
      (
        await putPrecedence({
          templateId: ids.template,
          otherTemplateId: created.id,
          answer: 'nobody',
        })
      ).statusCode,
    ).toBe(422);
  });

  it('drops the answer of a pair an edit no longer makes collide', async () => {
    await seedEditGraph();
    const created = await createAnsweredSantaCeia();

    const edited = await patch({
      templateId: created.id,
      payload: santaCeia({
        blocks: [{ label: 'Ceia', startTime: '09:30', endTime: '10:30' }],
      }),
    });

    expect(edited.statusCode).toBe(200);
    expect((await listPrecedences(created.id)).json()).toEqual({
      precedences: [
        {
          otherTemplateId: ids.template,
          otherTemplateName: 'Sunday',
          answer: 'thisWins',
        },
      ],
    });
    expect((await listPrecedences(ids.sibling)).json()).toEqual({
      precedences: [],
    });
  });

  it('drops its precedences when a template is deleted', async () => {
    await seedEditGraph();
    const created = await createAnsweredSantaCeia();

    expect((await del(created.id)).statusCode).toBe(204);

    expect(await precedenceRows()).toEqual([]);
    expect((await listPrecedences(ids.template)).json()).toEqual({
      precedences: [],
    });
  });
});
