import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import {
  assignment,
  church,
  cycle,
  event,
  eventTimeBlock,
  ministryParticipation,
  user,
} from '@church/db';
import { TypstCliRenderer } from '@lunalabs/document-rendering';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { eq, inArray } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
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
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { ScheduleExportController } from '@/modules/scheduling/api/controllers/schedule-export-controller';
import { DbScheduleChangeReader } from '@/modules/scheduling/application/db-schedule-change-reader';
import { DbScheduleExportReader } from '@/modules/scheduling/application/db-schedule-export-reader';
import type {
  ScheduleExportData,
  ScheduleExportPart,
} from '@/modules/scheduling/domain/contracts/application/schedule-export-reader';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleScheduleExportRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-schedule-export.repository';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import {
  TYPST_BINARY,
  TYPST_FONTS_DIR,
  TYPST_TEMPLATES_DIR,
  TYPST_VERSION,
} from '@/modules/scheduling/infrastructure/typst/typst-paths';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import {
  CARD_IMAGES_TEST_TIMEOUT_MS,
  pdfPayload,
  TEST_RENDER_TIMEOUT_MS,
} from '@/tests/test-support/export-render';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import {
  EXPORT_CHURCH_A,
  type ExportPersona,
  type ScheduleExportFixture,
  seedCardServices,
  seedScheduleExport,
  seedSectorServices,
} from '@/tests/test-support/schedule-export-fixture';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const db = schedulingTestDb;
const activeChurchResolver = { resolve: vi.fn() };

let app: FastifyTypedInstance;

const typstRenderer = new TypstCliRenderer({
  objectStorage: new InMemoryObjectStorage(),
  config: {
    binary: TYPST_BINARY,
    version: TYPST_VERSION,
    fontsDir: TYPST_FONTS_DIR,
    templatesDir: TYPST_TEMPLATES_DIR,
    timeoutMs: TEST_RENDER_TIMEOUT_MS,
    cacheBytes: 10 * 1024 * 1024,
    concurrency: 2,
  },
});

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const participationRepository = new DrizzleMinistryParticipationRepository({
    db,
  });
  const controller = new ScheduleExportController({
    scheduleExportReader: new DbScheduleExportReader({
      scheduleExportRepository: new DrizzleScheduleExportRepository({ db }),
      eventGroupRepository: new DrizzleEventGroupRepository({
        db,
        ministrySchedulingSettingsRepository:
          new DrizzleMinistrySchedulingSettingsRepository({ db }),
      }),
      scheduleChangeReader: new DbScheduleChangeReader({
        assignmentRepository: new DrizzleAssignmentRepository({ db }),
        participationRepository,
        roleRepository: new DrizzleRoleRepository({ db }),
        shiftRepository: new DrizzleShiftRepository({ db }),
      }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      typstRenderer,
    }),
    activeChurchResolver: activeChurchResolver as never,
    sessionGateway: testSessionGateway(),
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        permissionCatalog,
        actorRepository: new DrizzleAuthorityActorResolver({ db }),
        scopeRepository: {} as never,
        ministryRepository,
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

let fixture: ScheduleExportFixture;

beforeEach(async () => {
  vi.resetAllMocks();
  setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
  await resetSchedulingPhase3Db();
  fixture = await seedScheduleExport();
  signIn('leader');
});

afterEach(() => {
  resetClock();
});

function signIn(persona: ExportPersona) {
  const { userId, volunteerId } = fixture.personas[persona];
  mockGetSession.mockResolvedValue({
    user: { id: userId },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: EXPORT_CHURCH_A,
    volunteerId,
    autoSelected: false,
  });
}

interface ExportRequest {
  ministryId?: string;
  cycleId?: string;
  locale?: 'en' | 'pt-BR';
}

function exportUrl(
  kind: 'data' | 'file' | 'preview',
  request: ExportRequest = {},
) {
  const ministryId = request.ministryId ?? fixture.kidsId;
  const cycleId = request.cycleId ?? fixture.octoberId;
  return `/api/v1/export/ministries/${ministryId}/cycles/${cycleId}/${kind}`;
}

function readData(request: ExportRequest & { query?: string } = {}) {
  return app.inject({
    method: 'GET',
    url: `${exportUrl('data', request)}${request.query ?? ''}`,
  });
}

/** Carla Dias deleted their account: those places keep no Volunteer (spec #1545). */
async function emptyCarlasLink() {
  await db
    .update(assignment)
    .set({ volunteerId: null })
    .where(eq(assignment.volunteerId, fixture.carlaId));
}

async function renameUsers(names: Record<string, string>) {
  for (const [from, to] of Object.entries(names)) {
    await db.update(user).set({ name: to }).where(eq(user.name, from));
  }
}

/** Every person's name in the export's order, empty spots left out. */
function namesIn({ parts }: Pick<ScheduleExportData, 'parts'>): string[] {
  return parts.flatMap(({ groups }) =>
    groups.flatMap(({ events }) =>
      events.flatMap(({ timeBlocks }) =>
        timeBlocks.flatMap(({ shifts }) =>
          shifts.flatMap(({ sectors }) =>
            sectors.flatMap(({ people }) =>
              people.flatMap(({ name }) => (name === null ? [] : [name])),
            ),
          ),
        ),
      ),
    ),
  );
}

async function peopleNames(query: string) {
  return namesIn((await readData({ query })).json());
}

function readPdf(request: ExportRequest = {}) {
  return app.inject({
    method: 'GET',
    url: `${exportUrl('file', request)}?format=pdf`,
    cookies: { [appConfig.localeCookieName]: request.locale ?? 'pt-BR' },
  });
}

interface PreviewRequest extends ExportRequest {
  format?: 'pdf' | 'png';
  page?: number;
}

function readPng(request: ExportRequest = {}) {
  return app.inject({
    method: 'GET',
    url: `${exportUrl('file', request)}?format=png`,
  });
}

interface CardsRequest extends ExportRequest {
  split?: 'none' | 'week';
  /** Uma por parte's 1-based part; left out, the single export. */
  part?: number;
  page?: number;
}

function readCards({
  split = 'none',
  part,
  page = 1,
  ...request
}: CardsRequest = {}) {
  const per = part === undefined ? '&per=export' : `&per=part&part=${part}`;
  return app.inject({
    method: 'GET',
    url: `${exportUrl('file', request)}?format=png&layout=phone&split=${split}${per}&page=${page}`,
    cookies: { [appConfig.localeCookieName]: request.locale ?? 'pt-BR' },
  });
}

/** Every card image of a part, its file name and size, read until the 404 past the last. */
async function readAllCards(request: Omit<CardsRequest, 'page'> = {}) {
  const images = [];
  for (let page = 1; ; page += 1) {
    const response = await readCards({ ...request, page });
    if (response.statusCode === 404) return images;
    expect(response.statusCode).toBe(200);
    images.push({
      name: decodeURIComponent(
        /filename\*=UTF-8''(.*)$/.exec(
          response.headers['content-disposition'] as string,
        )?.[1] ?? '',
      ),
      size: pngSize(response.rawPayload),
    });
  }
}

interface CardsPdfRequest extends ExportRequest {
  split?: 'none' | 'week';
}

/**
 * The cards' PDF, one page per image: each page's size in points and its
 * text in content order.
 */
async function readCardsPdf({
  split = 'none',
  ...request
}: CardsPdfRequest = {}) {
  const response = await app.inject({
    method: 'GET',
    url: `${exportUrl('file', request)}?format=pdf&layout=phone&split=${split}&per=export`,
    cookies: { [appConfig.localeCookieName]: request.locale ?? 'pt-BR' },
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers['content-type']).toBe('application/pdf');
  const info = poppler('pdfinfo', response, { allPages: true });
  return {
    sizes: [
      ...info.matchAll(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+) pts/g),
    ].map(([, width, height]) => ({
      width: Number(width),
      height: Number(height),
    })),
    pages: poppler('pdftotext', response, { raw: true })
      .split('\f')
      .filter((page) => page.trim())
      .map((page) => page.replace(/\s+/g, ' ').trim()),
  };
}

const DECEMBER_SUNDAYS = [
  '2026-12-06',
  '2026-12-13',
  '2026-12-20',
  '2026-12-27',
];

function readPreview({
  format = 'pdf',
  page = 1,
  ...request
}: PreviewRequest = {}) {
  return app.inject({
    method: 'GET',
    url: `${exportUrl('preview', request)}?format=${format}&page=${page}`,
  });
}

/** An SVG page's size in points, from its root element. */
function svgSize(svg: string) {
  const [, width, height] =
    /^<svg viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
  return { width: Number(width), height: Number(height) };
}

/** A PNG's size in pixels, from its IHDR chunk. */
function pngSize(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

interface PopplerOptions {
  /** pdftotext in content order: a cell's words stay together. */
  raw?: boolean;
  /** pdfinfo lists every page's size. */
  allPages?: boolean;
}

function poppler(
  tool: 'pdftotext' | 'pdffonts' | 'pdfinfo',
  response: LightMyRequestResponse,
  { raw = false, allPages = false }: PopplerOptions = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'export-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
  const args =
    tool === 'pdftotext'
      ? [raw ? '-raw' : '-layout', path, '-']
      : allPages
        ? ['-f', '1', '-l', '999', path]
        : [path];
  return execFileSync(tool, args, { encoding: 'utf8' });
}

const BERCARIO = 'Berçário';
const MATERNAL = 'Maternal';

/** The October tree with every hidden cancelled scope left out. */
const OCTOBER_EVENTS = [
  {
    startDay: '2026-10-04',
    endDay: '2026-10-04',
    title: 'Culto da Família',
    cancelled: false,
    timeBlocks: [
      {
        label: 'Manhã',
        cancelled: false,
        shifts: [
          {
            label: 'Turno 1',
            day: null,
            startTime: '09:00',
            endTime: '10:30',
            sectors: [
              {
                name: BERCARIO,
                paletteIndex: 1,
                people: [
                  { name: 'Ana Souza', role: 'Auxiliar' },
                  { name: 'Carla Dias', role: 'Professor' },
                ],
              },
              {
                name: MATERNAL,
                paletteIndex: 2,
                people: [{ name: 'Bruno Lima', role: 'Professor' }],
              },
            ],
          },
          {
            label: 'Turno 2',
            day: null,
            startTime: '10:30',
            endTime: '12:00',
            sectors: [
              {
                name: BERCARIO,
                paletteIndex: 1,
                people: [{ name: 'Ána  Souza', role: 'Professor' }],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    startDay: '2026-10-07',
    endDay: '2026-10-07',
    title: 'Culto de Quarta',
    cancelled: false,
    timeBlocks: [
      {
        label: null,
        cancelled: false,
        shifts: [
          {
            label: null,
            day: null,
            startTime: '19:30',
            endTime: '21:00',
            sectors: [
              {
                name: MATERNAL,
                paletteIndex: 2,
                people: [{ name: 'Bruno Lima', role: 'Professor' }],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    startDay: '2026-10-11',
    endDay: '2026-10-11',
    title: 'Culto da Família',
    cancelled: true,
    timeBlocks: [],
  },
  {
    startDay: '2026-10-14',
    endDay: '2026-10-14',
    title: 'Culto de Quarta',
    cancelled: false,
    timeBlocks: [{ label: 'Louvor', cancelled: true, shifts: [] }],
  },
  {
    startDay: '2026-10-24',
    endDay: '2026-10-25',
    title: 'Retiro',
    cancelled: false,
    timeBlocks: [
      {
        label: 'Retiro',
        cancelled: false,
        shifts: ['2026-10-24', '2026-10-25'].map((day) => ({
          label: null,
          day,
          startTime: '08:00',
          endTime: '12:00',
          sectors: [
            {
              name: BERCARIO,
              paletteIndex: 1,
              people: [{ name: 'Carla Dias', role: 'Professor' }],
            },
          ],
        })),
      },
    ],
  },
];

/** The October Events' Shifts, by Event. */
const [sundayShifts, wednesdayShifts, , , retreatShifts] = OCTOBER_EVENTS.map(
  (exported) => exported.timeBlocks[0]?.shifts ?? [],
);

/** The October services in date and time order; only the Retiro's title is used once. */
const OCTOBER_SERVICES = [
  {
    startDay: '2026-10-04',
    endDay: '2026-10-04',
    title: 'Culto da Família',
    oneOff: false,
    cancelled: false,
    startTime: '09:00',
    endTime: '12:00',
    shifts: sundayShifts,
  },
  {
    startDay: '2026-10-07',
    endDay: '2026-10-07',
    title: 'Culto de Quarta',
    oneOff: false,
    cancelled: false,
    startTime: '19:30',
    endTime: '21:00',
    shifts: wednesdayShifts,
  },
  ...['2026-10-11 Culto da Família', '2026-10-14 Culto de Quarta'].map(
    (service) => {
      const [day = '', ...title] = service.split(' ');
      return {
        startDay: day,
        endDay: day,
        title: title.join(' '),
        oneOff: false,
        cancelled: true,
        startTime: null,
        endTime: null,
        shifts: [],
      };
    },
  ),
  {
    startDay: '2026-10-24',
    endDay: '2026-10-25',
    title: 'Retiro',
    oneOff: true,
    cancelled: false,
    startTime: '08:00',
    endTime: '12:00',
    shifts: retreatShifts,
  },
];

describe('GET /export/ministries/:ministryId/cycles/:cycleId/data', () => {
  it.each([
    ['admin', 200],
    ['leader', 200],
    ['volunteer', 403],
    ['member', 403],
    ['otherLeader', 404],
  ] as const)('answers %s with %i', async (persona, status) => {
    signIn(persona);
    expect((await readData()).statusCode).toBe(status);
    expect((await readPdf()).statusCode).toBe(status);
    expect((await readPng()).statusCode).toBe(status);
    expect((await readPreview()).statusCode).toBe(status);
  });

  it('refuses a Ministry or Cycle of another Church, and a Cycle with no Schedule, as 404', async () => {
    signIn('admin');
    for (const request of [
      { ministryId: fixture.foreignMinistryId },
      { cycleId: fixture.foreignCycleId },
      { cycleId: fixture.decemberId },
    ]) {
      expect((await readData(request)).statusCode).toBe(404);
      expect((await readPdf(request)).statusCode).toBe(404);
      expect((await readPreview(request)).statusCode).toBe(404);
    }
  });

  it('reads the whole Cycle as one ordered tree of facts in Church time', async () => {
    const response = await readData();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ministry: { name: 'Kids' },
      cycle: {
        name: 'Outubro 2026',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
      },
      range: { from: '2026-10-01', to: '2026-10-31' },
      isDraft: false,
      hasUnsentChanges: true,
      singleSector: null,
      singleRole: null,
      duplicateNames: [['Ana Souza', 'Ána  Souza']],
      parts: [
        {
          kind: 'all',
          name: null,
          week: null,
          path: [],
          singleSector: null,
          singleRole: null,
          groups: [{ kind: 'list', name: null, events: OCTOBER_EVENTS }],
          services: OCTOBER_SERVICES,
        },
      ],
    });
  });

  it('brings a hidden cancelled Event and block back once shown again', async () => {
    await db
      .update(event)
      .set({ isHidden: false })
      .where(eq(event.id, fixture.hiddenSundayId));
    await db
      .update(eventTimeBlock)
      .set({ isHidden: false })
      .where(eq(eventTimeBlock.id, fixture.hiddenBlockId));

    const { events } = (await readData()).json().parts[0].groups[0];

    expect(events).toEqual([
      ...OCTOBER_EVENTS.slice(0, 3),
      {
        ...OCTOBER_EVENTS[3],
        timeBlocks: [
          { label: 'Louvor', cancelled: true, shifts: [] },
          { label: 'Palavra', cancelled: true, shifts: [] },
        ],
      },
      {
        startDay: '2026-10-18',
        endDay: '2026-10-18',
        title: 'Culto da Família',
        cancelled: true,
        timeBlocks: [],
      },
      OCTOBER_EVENTS[4],
    ]);
  });

  it('marks a never-published Schedule as a draft with its empty spots', async () => {
    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(inArray(ministryParticipation.id, fixture.participationIds));

    const body = (await readData()).json();

    expect(body.isDraft).toBe(true);
    expect(body.hasUnsentChanges).toBe(false);
    expect(
      body.parts[0].groups[0].events[0].timeBlocks[0].shifts[0].sectors[0],
    ).toEqual({
      name: BERCARIO,
      paletteIndex: 1,
      people: [
        { name: 'Ana Souza', role: 'Auxiliar' },
        { name: null, role: 'Auxiliar' },
        { name: 'Carla Dias', role: 'Professor' },
      ],
    });
  });

  describe('with a place whose Person deleted their account', () => {
    const DELETED = { name: null, role: 'Professor', deletedAccount: true };

    /** The tree with each of Carla Dias's places (Berçário, Professor) unnamed. */
    function withCarlaDeleted(tree: unknown): unknown {
      return JSON.parse(
        JSON.stringify(tree).replaceAll(
          JSON.stringify({ name: 'Carla Dias', role: 'Professor' }),
          JSON.stringify(DELETED),
        ),
      );
    }

    beforeEach(async () => {
      await emptyCarlasLink();
    });

    it('keeps the place filled, in the same order, with no name', async () => {
      const body = (await readData()).json();

      expect(body.parts[0].groups[0].events).toEqual(
        withCarlaDeleted(OCTOBER_EVENTS),
      );
      expect(body.parts[0].services).toEqual(
        withCarlaDeleted(OCTOBER_SERVICES),
      );
      expect(body.duplicateNames).toEqual([['Ana Souza', 'Ána  Souza']]);
    });

    it('counts it filled on a draft, opening no spot for it', async () => {
      await db
        .update(ministryParticipation)
        .set({ state: 'assigning' })
        .where(inArray(ministryParticipation.id, fixture.participationIds));

      const body = (await readData()).json();

      expect(
        body.parts[0].groups[0].events[0].timeBlocks[0].shifts[0].sectors[0],
      ).toEqual({
        name: BERCARIO,
        paletteIndex: 1,
        people: [
          { name: 'Ana Souza', role: 'Auxiliar' },
          { name: null, role: 'Auxiliar' },
          DELETED,
        ],
      });
    });
  });

  it('is no draft once any Event of the Cycle was published, and shows no empty spots', async () => {
    const [published, ...rest] = fixture.participationIds;
    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(inArray(ministryParticipation.id, rest));

    const body = (await readData()).json();

    expect(published).toBeDefined();
    expect(body.isDraft).toBe(false);
    expect(body.parts[0].groups[0].events).toEqual(OCTOBER_EVENTS);
  });

  it('dashes a service nobody fills on the phone cards, never a blank card', async () => {
    await db.delete(assignment);

    const { pages } = await readCardsPdf();

    expect(pages.join(' ')).toContain('—');
  });

  it('flags names that clash ignoring case, accents and extra spaces', async () => {
    await db
      .update(user)
      .set({ name: ' ANA souza ' })
      .where(eq(user.name, 'Bruno Lima'));

    const body = (await readData()).json();

    expect(body.duplicateNames).toEqual([
      [' ANA souza ', 'Ana Souza', 'Ána  Souza'],
    ]);
  });

  it('reads full names unless asked for first and last', async () => {
    await renameUsers({
      'Carla Dias': 'Carla Maria de Souza Dias',
      'Bruno Lima': 'Bruno',
    });

    expect(await peopleNames('')).toEqual(await peopleNames('?names=full'));
    expect(await peopleNames('')).toEqual([
      'Ana Souza',
      'Carla Maria de Souza Dias',
      'Bruno',
      'Ána  Souza',
      'Bruno',
      'Carla Maria de Souza Dias',
      'Carla Maria de Souza Dias',
    ]);
    // The two Ana Souzas already read the same, so they keep their full names.
    expect(await peopleNames('?names=short')).toEqual([
      'Ana Souza',
      'Carla Dias',
      'Bruno',
      'Ána  Souza',
      'Bruno',
      'Carla Dias',
      'Carla Dias',
    ]);
  });

  it('keeps full names for people who would shorten alike anywhere in the export', async () => {
    await renameUsers({
      'Carla Dias': 'Carla Maria Dias',
      'Bruno Lima': 'carla  Beatriz DIAS',
      'Ana Souza': 'Ana Maria Souza',
    });

    // Split by week, the two Carlas never share a part yet still clash.
    const body = (await readData({ query: '?names=short&split=week' })).json();

    // Ana Maria Souza shortens to what Ána  Souza reads ignoring accents.
    expect(
      (body.parts as ScheduleExportPart[]).map((part) =>
        namesIn({ parts: [part] }),
      ),
    ).toEqual([
      [
        'Ana Maria Souza',
        'Carla Maria Dias',
        'carla  Beatriz DIAS',
        'Ána  Souza',
      ],
      ['carla  Beatriz DIAS'],
      [],
      ['Carla Maria Dias', 'Carla Maria Dias'],
    ]);
  });

  it('refuses names it does not know', async () => {
    expect((await readData({ query: '?names=initials' })).statusCode).toBe(422);
  });

  it('states a whole-export single Sector and Role once', async () => {
    const body = (await readData({ cycleId: fixture.novemberId })).json();

    expect(body).toMatchObject({
      singleSector: BERCARIO,
      singleRole: 'Professor',
      duplicateNames: [],
      parts: [{ name: null, singleSector: BERCARIO, singleRole: 'Professor' }],
    });
  });
});

describe('GET /export/ministries/:ministryId/cycles/:cycleId/file', () => {
  it('downloads Datas em colunas as an A4 landscape text PDF with its fonts embedded', async () => {
    const response = await readPdf();

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="Escala - Kids - Outubro 2026.pdf"; filename*=UTF-8''Escala%20-%20Kids%20-%20Outubro%202026.pdf`,
    );
    expect(poppler('pdfinfo', response)).toMatch(
      /Page size:\s+841\.89 x 595\.276 pts \(A4\)/,
    );
    expect(poppler('pdfinfo', response)).toMatch(/Pages:\s+1\n/);
    expect(poppler('pdffonts', response)).toMatch(
      /AtkinsonHyperlegible-Bold\s.*yes/,
    );
    const text = poppler('pdftotext', response).replace(/\s+/g, ' ');
    for (const expected of [
      // The header: Ministry · Cycle · dates, then the dates on this image.
      'Kids Outubro 2026 · 01/10/2026 – 31/10/2026',
      'dom 4 out – dom 25 out',
      // Each service: its date and whole time block.
      'DOM 4 out',
      '09h00–12h00',
      'QUA 7 out',
      '19h30–21h00',
      // Each Shift of a block: only its time, in its own box.
      '09h00–10h30',
      '10h30–12h00',
      // A multi-day Event: its day span, its title as a one-off, each Shift's day.
      'SÁB 24 out – DOM 25 out',
      'Retiro',
      'sáb 24 out · 08h00–12h00',
      'dom 25 out · 08h00–12h00',
      // One bullet per person.
      '• Ana Souza',
      '• Carla Dias',
      '• Ána Souza',
      '• Bruno Lima',
    ]) {
      expect(text).toContain(expected);
    }
    // Each Sector once, in a strip beside its Role rows (a cell spanning rows
    // is written after the first of them), in content order.
    const raw = poppler('pdftotext', response, { raw: true }).replace(
      /\s+/g,
      ' ',
    );
    expect(raw.match(/Berçário/g)).toHaveLength(1);
    expect(raw.match(/Maternal/g)).toHaveLength(1);
    expect(raw).toMatch(
      / Auxiliar 09h00–10h30 • Ana Souza .* Berçário Professor 09h00–10h30 • Carla Dias .* Maternal Professor 09h00–10h30 • Bruno Lima /,
    );
    // The cancelled Event and the cancelled block: a red strip each.
    expect(raw.match(/Cancelado/g)).toHaveLength(2);
    expect(raw).not.toContain('Não haverá culto');
    // A regular service is known by its day and time, not its title; Event
    // groups, block labels and Shift names add nothing.
    for (const unexpected of [
      'Culto da Família',
      'Culto de Quarta',
      'Manhã',
      'Louvor',
      'Turno 1',
      'Davi Rocha',
      'Ensaio',
      'Palavra',
      'Rascunho',
    ]) {
      expect(text).not.toContain(unexpected);
    }
  });

  it('writes the fixed text in the locale-cookie language', async () => {
    const pdf = await readPdf({ locale: 'en' });
    const text = poppler('pdftotext', pdf).replace(/\s+/g, ' ');

    expect(poppler('pdftotext', pdf, { raw: true })).toMatch(/Cancelled/);
    expect(text).toContain('19:30–21:00');
    expect(text).not.toContain('19h30');
  });

  it('tags a draft in the header, shows its empty spots and names the one Sector and Role on its rows', async () => {
    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(inArray(ministryParticipation.id, fixture.participationIds));

    const draft = poppler('pdftotext', await readPdf()).replace(/\s+/g, ' ');
    const single = poppler(
      'pdftotext',
      await readPdf({ cycleId: fixture.novemberId }),
      { raw: true },
    ).replace(/\s+/g, ' ');

    expect(draft).toMatch(
      /^ ?Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Rascunho /,
    );
    expect(draft).toContain('• Vaga');
    expect(single).toContain('Berçário Professor');
  });

  it('prints a place whose Person deleted their account as Conta excluída, in the locale', async () => {
    await emptyCarlasLink();

    const pt = poppler('pdftotext', await readPdf()).replace(/\s+/g, ' ');
    const en = poppler('pdftotext', await readPdf({ locale: 'en' })).replace(
      /\s+/g,
      ' ',
    );

    expect(pt).toContain('• Conta excluída');
    expect(pt).not.toContain('Carla Dias');
    expect(pt).not.toContain('• Vaga');
    expect(en).toContain('• Deleted account');
  });

  it('says once in the header that everyone serves as the one Role in the one Sector, in every layout', async () => {
    for (const layout of ['columns', 'rows', 'wall', 'phone']) {
      const response = await app.inject({
        method: 'GET',
        url: `${exportUrl('file', { cycleId: fixture.novemberId })}?format=pdf&layout=${layout}`,
        cookies: { [appConfig.localeCookieName]: 'pt-BR' },
      });
      const text = poppler('pdftotext', response).replace(/\s+/g, ' ');

      expect(text, layout).toContain('Todos servem como Professor em Berçário');
      expect(text.match(/Todos servem/g), layout).toHaveLength(1);
    }
  });

  it('suffixes a draft file name with Rascunho, in the locale', async () => {
    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(inArray(ministryParticipation.id, fixture.participationIds));

    const pt = await readPdf();
    const en = await readPdf({ locale: 'en' });

    expect(pt.headers['content-disposition']).toContain(
      'filename="Escala - Kids - Outubro 2026 - Rascunho.pdf"',
    );
    expect(en.headers['content-disposition']).toContain(
      'filename="Schedule - Kids - Outubro 2026 - Draft.pdf"',
    );
  });

  it('exports a published Schedule with unsent changes as it stands, unstamped', async () => {
    const data = (await readData()).json();
    const text = poppler('pdftotext', await readPdf()).replace(/\s+/g, ' ');

    expect(data).toMatchObject({ isDraft: false, hasUnsentChanges: true });
    // Ána Souza's Assignment was made after publishing and not sent yet.
    expect(text).toContain('• Ána Souza');
    expect(text).not.toContain('Rascunho');
    expect(text).not.toContain('Vaga');
  });

  it('prints clashing names exactly as registered', async () => {
    // pdftotext reads Typst's two spaces as one; the accent shows nothing was folded.
    const text = poppler('pdftotext', await readPdf());

    expect(text).toMatch(/•\s+Ána Souza/);
    expect(text).toMatch(/•\s+Ana Souza/);
  });

  it('prints first and last names in the file and preview with names=short', async () => {
    await renameUsers({ 'Carla Dias': 'Carla Maria de Souza Dias' });
    const read = (kind: 'file' | 'preview', names: string) =>
      app.inject({
        method: 'GET',
        url: `${exportUrl(kind)}?format=pdf&names=${names}`,
      });

    const short = poppler('pdftotext', await read('file', 'short'));
    // A long name may wrap in its column: read the words in order.
    const full = poppler('pdftotext', await read('file', 'full'), {
      raw: true,
    }).replace(/\s+/g, ' ');

    expect(short).toMatch(/•\s+Carla Dias/);
    expect(short).not.toContain('Maria de Souza');
    expect(full).toMatch(/•\s+Carla Maria de Souza Dias/);
    // SVG glyphs are paths: the render cache must not hand back the full-name page.
    const shortPreview = await read('preview', 'short');
    expect(shortPreview.statusCode).toBe(200);
    expect(shortPreview.json().svg).not.toBe(
      (await read('preview', 'full')).json().svg,
    );
  });

  it('returns byte-identical files for identical requests', async () => {
    const first = pdfPayload(await readPdf());
    const second = pdfPayload(await readPdf());

    expect(Buffer.compare(first, second)).toBe(0);
  });

  it('removes banned characters from the file name', async () => {
    await db
      .update(cycle)
      .set({ name: 'Out: 2026/27?' })
      .where(eq(cycle.id, fixture.octoberId));

    const response = await readPdf({ locale: 'en' });

    expect(response.headers['content-disposition']).toContain(
      'filename="Schedule - Kids - Out 202627.pdf"',
    );
  });

  it('downloads Datas em colunas by default as one 1600×1131 PNG when it fits', async () => {
    const response = await readPng();

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="Escala - Kids - Outubro 2026.png"; filename*=UTF-8''Escala%20-%20Kids%20-%20Outubro%202026.png`,
    );
    expect(pngSize(response.rawPayload)).toEqual({ width: 1600, height: 1131 });
    const columns = await app.inject({
      method: 'GET',
      url: `${exportUrl('file')}?format=png&layout=columns`,
    });
    expect(columns.rawPayload.equals(response.rawPayload)).toBe(true);
    expect((await readPreview({ format: 'png', page: 2 })).statusCode).toBe(
      404,
    );
  });

  it('downloads Datas em linhas as 1600×1131 images and a PDF of the same pages', async () => {
    const png = await app.inject({
      method: 'GET',
      url: `${exportUrl('file')}?format=png&layout=rows`,
    });
    const pdf = await app.inject({
      method: 'GET',
      url: `${exportUrl('file')}?format=pdf&layout=rows`,
    });

    expect(png.statusCode).toBe(200);
    expect(png.headers['content-disposition']).toBe(
      `attachment; filename="Escala - Kids - Outubro 2026.png"; filename*=UTF-8''Escala%20-%20Kids%20-%20Outubro%202026.png`,
    );
    expect(pngSize(png.rawPayload)).toEqual({ width: 1600, height: 1131 });
    expect(pdf.statusCode).toBe(200);
    expect(poppler('pdfinfo', pdf)).toMatch(
      /Page size:\s+841\.89 x 595\.276 pts \(A4\)/,
    );
    expect(poppler('pdfinfo', pdf)).toMatch(/Pages:\s+1\n/);
    const text = poppler('pdftotext', pdf).replace(/\s+/g, ' ');
    for (const expected of [
      'Kids Outubro 2026 · 01/10/2026 – 31/10/2026',
      'dom 4 out – dom 25 out',
      'DOM 4 out',
      '09h00–12h00',
      // Each Shift row: its time in its own column.
      '09h00–10h30',
      '10h30–12h00',
      'QUA 7 out',
      '19h30–21h00',
      'Retiro',
      '• Ana Souza',
      '• Carla Dias',
      '• Ána Souza',
      '• Bruno Lima',
    ]) {
      expect(text).toContain(expected);
    }
    const raw = poppler('pdftotext', pdf, { raw: true }).replace(/\s+/g, ' ');
    // The Sectors across the top, then each service down in date order.
    expect(raw).toMatch(
      /Berçário Maternal .* DOM 4 out .* QUA 7 out .* DOM 11 out .* QUA 14 out .* SÁB 24 out – DOM 25 out/,
    );
    // The cancelled Event and the cancelled block: a red row each.
    expect(raw.match(/Cancelado/g)).toHaveLength(2);
    expect(raw).not.toContain('Não haverá culto');
    const preview = await app.inject({
      method: 'GET',
      url: `${exportUrl('preview')}?format=png&layout=rows&page=2`,
    });
    expect(preview.statusCode).toBe(404);
  });

  it(
    'runs each group of 5 Sectors of Datas em linhas through every date, cutting images only between services',
    async () => {
      await seedSectorServices({
        fixture,
        cycleId: fixture.decemberId,
        days: [
          ...DECEMBER_SUNDAYS,
          '2026-12-02',
          '2026-12-09',
          '2026-12-16',
          '2026-12-23',
        ],
        shifts: 3,
        sectors: 7,
        perSector: 2,
      });
      const request = { cycleId: fixture.decemberId };
      const pdf = await app.inject({
        method: 'GET',
        url: `${exportUrl('file', request)}?format=pdf&layout=rows`,
      });
      const images = [];
      for (let page = 1; ; page += 1) {
        const response = await app.inject({
          method: 'GET',
          url: `${exportUrl('file', request)}?format=png&layout=rows&page=${page}`,
        });
        if (response.statusCode === 404) break;
        images.push({
          name: response.headers['content-disposition'],
          size: pngSize(response.rawPayload),
        });
      }

      expect(images.map((image) => image.name)).toEqual(
        [1, 2, 3, 4].map(
          (part) =>
            `attachment; filename="Escala - Kids - Dezembro 2026 - parte ${part} de 4.png"; filename*=UTF-8''${encodeURIComponent(`Escala - Kids - Dezembro 2026 - parte ${part} de 4.png`)}`,
        ),
      );
      for (const { size } of images) {
        expect(size).toEqual({ width: 1600, height: 1131 });
      }
      expect(poppler('pdfinfo', pdf)).toMatch(/Pages:\s+4\n/);
      const pages = poppler('pdftotext', pdf, { raw: true })
        .split('\f')
        .filter((page) => page.trim())
        .map((page) => page.replace(/\s+/g, ' '));
      const firstGroup = 'Sala 01 Sala 02 Sala 03 Sala 04 Sala 05';
      const dates = (page: string) => page.match(/(?:QUA|DOM) \d+ dez/g) ?? [];
      const december = [
        'QUA 2 dez',
        'DOM 6 dez',
        'QUA 9 dez',
        'DOM 13 dez',
        'QUA 16 dez',
        'DOM 20 dez',
        'QUA 23 dez',
        'DOM 27 dez',
      ];
      // The first 5 Sectors run through every date, then the last 2 do.
      expect(pages.flatMap(dates)).toEqual([...december, ...december]);
      expect(
        pages.map((page) => [
          page.includes(firstGroup),
          page.includes('Sala 06 Sala 07'),
        ]),
      ).toEqual([
        [true, false],
        [true, true],
        [false, true],
        [false, true],
      ]);
      for (const page of pages) {
        // Every service on an image has all 3 of its Shift rows there.
        for (const time of ['08h00–08h59', '09h00–09h59', '10h00–10h59']) {
          expect(page.split(time).length - 1).toBe(dates(page).length);
        }
      }
    },
    CARD_IMAGES_TEST_TIMEOUT_MS,
  );

  it('downloads Cartões para celular as one 1080 px image when they fit in 1600 px', async () => {
    const response = await readCards();

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename="Escala - Kids - Outubro 2026.png"; filename*=UTF-8''Escala%20-%20Kids%20-%20Outubro%202026.png`,
    );
    const png = pngSize(response.rawPayload);
    expect(png.width).toBe(1080);
    expect(png.height).toBeLessThanOrEqual(1600);
    expect((await readCards({ page: 2 })).statusCode).toBe(404);
  });

  it('draws one card per service in date order, each Shift in its box and a cancelled service red', async () => {
    const { sizes, pages } = await readCardsPdf();

    expect(sizes).toHaveLength(1);
    expect(pages).toEqual([
      [
        // The shared header: the Schedule, then the dates the image shows.
        'Kids Outubro 2026 · 01/10/2026 – 31/10/2026 dom 4 out – dom 25 out 1 / 1',
        // A service's date and whole time block, then each Shift's time in
        // its box over Sector › Role › names.
        'DOM 4 out 09h00–12h00',
        '09h00–10h30 Berçário Auxiliar • Ana Souza Professor • Carla Dias',
        'Maternal Professor • Bruno Lima',
        '10h30–12h00 Berçário Professor • Ána Souza',
        // One Shift: no box, the time block says its time.
        'QUA 7 out 19h30–21h00 Maternal Professor • Bruno Lima',
        // The cancelled Event and the cancelled block: a red card each.
        'DOM 11 out Cancelado',
        'QUA 14 out Cancelado',
        // A multi-day Event: its day span, its one-off title, each Shift's day.
        'SÁB 24 out – DOM 25 out 08h00–12h00 Retiro',
        'sáb 24 out · 08h00–12h00 Berçário Professor • Carla Dias',
        'dom 25 out · 08h00–12h00 Berçário Professor • Carla Dias',
      ].join(' '),
    ]);
  });

  it(
    'cuts the extra large Ministry into 1080 px images at most 1600 px tall, a PDF page each',
    async () => {
      const cycleId = fixture.decemberId;
      await seedSectorServices({
        fixture,
        cycleId,
        days: [...DECEMBER_SUNDAYS, '2026-12-02', '2026-12-09'],
        shifts: 2,
        sectors: 16,
        perSector: 3,
      });

      const images = await readAllCards({ cycleId });
      const pdf = await readCardsPdf({ cycleId });

      expect(images.map(({ name }) => name)).toEqual(
        Array.from(
          { length: 6 },
          (_, index) =>
            `Escala - Kids - Dezembro 2026 - parte ${index + 1} de 6.png`,
        ),
      );
      expect(pdf.sizes).toHaveLength(images.length);
      for (const [index, { size }] of images.entries()) {
        expect(size.width).toBe(1080);
        expect(size.height).toBeLessThanOrEqual(1600);
        expect(pdf.sizes[index]?.width).toBe(540);
        // 2 px a point, the PNG rounded to whole pixels.
        expect(pdf.sizes[index]?.height).toBeCloseTo(size.height / 2, 0);
      }
      // One whole card an image, in date order.
      expect(
        pdf.pages.map((page) => page.match(/(?:QUA|DOM) \d+ dez/g)),
      ).toEqual([
        ['QUA 2 dez'],
        ['DOM 6 dez'],
        ['QUA 9 dez'],
        ['DOM 13 dez'],
        ['DOM 20 dez'],
        ['DOM 27 dez'],
      ]);
    },
    CARD_IMAGES_TEST_TIMEOUT_MS,
  );

  it(
    'cuts a card taller than an image by Shift, then by runs of Sectors, tagging every piece',
    async () => {
      const cycleId = fixture.decemberId;
      await seedSectorServices({
        fixture,
        cycleId,
        days: ['2026-12-13'],
        shifts: 2,
        sectors: 4,
        perSector: 40,
      });

      const images = await readAllCards({ cycleId });
      const { pages } = await readCardsPdf({ cycleId });

      expect(images).toHaveLength(4);
      for (const { size } of images) {
        expect(size).toEqual({ width: 1080, height: expect.any(Number) });
        expect(size.height).toBeLessThanOrEqual(1600);
      }
      expect(
        pages.map((page) => ({
          head: page.includes('DOM 13 dez 08h00–09h59'),
          shift: ['08h00–08h59', '09h00–09h59'].filter((time) =>
            page.includes(`${time} Sala`),
          ),
          sectors: page.match(/Sala \d+/g),
          continued: page.includes('continuação'),
          goesOn: page.trim().endsWith('continua na próxima imagem →'),
        })),
      ).toEqual([
        {
          head: true,
          shift: ['08h00–08h59'],
          sectors: ['Sala 01', 'Sala 02', 'Sala 03'],
          continued: false,
          goesOn: true,
        },
        {
          head: true,
          shift: ['08h00–08h59'],
          sectors: ['Sala 04'],
          continued: true,
          goesOn: true,
        },
        {
          head: true,
          shift: ['09h00–09h59'],
          sectors: ['Sala 01', 'Sala 02', 'Sala 03'],
          continued: true,
          goesOn: true,
        },
        {
          head: true,
          shift: ['09h00–09h59'],
          sectors: ['Sala 04'],
          continued: true,
          goesOn: false,
        },
      ]);
    },
    CARD_IMAGES_TEST_TIMEOUT_MS,
  );

  it('cuts the cards within each part with Uma por parte, numbering its own images', async () => {
    const cycleId = fixture.decemberId;
    await seedCardServices({
      fixture,
      cycleId,
      days: ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
      shifts: 12,
    });
    await seedCardServices({
      fixture,
      cycleId,
      days: ['2026-12-16'],
      shifts: 12,
    });

    const names = [];
    for (const part of [1, 2]) {
      for (const { name } of await readAllCards({
        cycleId,
        split: 'week',
        part,
      })) {
        names.push(name);
      }
    }
    expect(
      (await readCards({ cycleId, split: 'week', part: 3 })).statusCode,
    ).toBe(404);

    expect(names).toEqual([
      'Escala - Kids - Dezembro 2026 - Semana 07–13 dez - parte 1 de 4.png',
      'Escala - Kids - Dezembro 2026 - Semana 07–13 dez - parte 2 de 4.png',
      'Escala - Kids - Dezembro 2026 - Semana 07–13 dez - parte 3 de 4.png',
      'Escala - Kids - Dezembro 2026 - Semana 07–13 dez - parte 4 de 4.png',
      'Escala - Kids - Dezembro 2026 - Semana 14–20 dez.png',
    ]);
  });

  it('heads every card image with the Schedule, its part, the draft tag, its dates and n / total', async () => {
    const cycleId = fixture.decemberId;
    await seedCardServices({
      fixture,
      cycleId,
      days: ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
      shifts: 12,
    });
    await seedCardServices({
      fixture,
      cycleId,
      days: ['2026-12-16'],
      shifts: 12,
    });
    const header = 'Kids Dezembro 2026 · 01/12/2026 – 31/12/2026';

    const whole = await readCardsPdf({ cycleId });
    await db
      .update(ministryParticipation)
      .set({ state: 'assigning' })
      .where(eq(ministryParticipation.ministryId, fixture.kidsId));
    const week = await readCardsPdf({ cycleId, split: 'week' });

    const heads = (pages: string[]) =>
      pages.map((page) => page.slice(0, page.indexOf(' 08h00–19h59')));
    const days = [
      ['ter 8 dez', 'TER 8 dez'],
      ['qua 9 dez', 'QUA 9 dez'],
      ['qui 10 dez', 'QUI 10 dez'],
      ['sex 11 dez', 'SEX 11 dez'],
      ['qua 16 dez', 'QUA 16 dez'],
    ];
    const single = 'Todos servem como Professor em Berçário';
    // Every image: the Schedule, then its dates, the one Role and Sector
    // everyone serves and n / total, then its card.
    expect(heads(whole.pages)).toEqual(
      days.map(
        ([shows, card], index) =>
          `${header} ${shows} ${single} ${index + 1} / 5 ${card}`,
      ),
    );
    // A split export's PDF holds every part, each image naming its part.
    expect(heads(week.pages)).toEqual(
      days.map(
        ([shows, card], index) =>
          `${header} ${index < 4 ? 'Semana 07–13 dez' : 'Semana 14–20 dez'} Rascunho ${shows} ${single} ${index + 1} / 5 ${card}`,
      ),
    );
  });

  it('names card images in the locale-cookie language', async () => {
    await seedCardServices({
      fixture,
      cycleId: fixture.decemberId,
      days: DECEMBER_SUNDAYS,
      shifts: 12,
    });

    const response = await readCards({
      cycleId: fixture.decemberId,
      locale: 'en',
      page: 2,
    });

    expect(response.headers['content-disposition']).toContain(
      'filename="Schedule - Kids - Dezembro 2026 - part 2 of 4.png"',
    );
  });

  it('previews each card image as an SVG page 540pt wide', async () => {
    const preview = await app.inject({
      method: 'GET',
      url: `${exportUrl('preview')}?format=png&layout=phone&page=1`,
    });

    expect(preview.statusCode).toBe(200);
    expect(svgSize(preview.json().svg).width).toBe(540);
  });

  it('refuses the removed table and card layouts', async () => {
    for (const layout of ['grid', 'cards']) {
      for (const format of ['png', 'pdf']) {
        const response = await app.inject({
          method: 'GET',
          url: `${exportUrl('file')}?format=${format}&layout=${layout}`,
        });
        expect(response.statusCode).toBe(422);
      }
    }
  });

  it('answers 404 past the last image or the one PDF, so every file is read in order', async () => {
    const first = await app.inject({
      method: 'GET',
      url: `${exportUrl('file')}?format=png&page=1`,
    });
    expect(first.statusCode).toBe(200);
    expect(first.rawPayload.equals((await readPng()).rawPayload)).toBe(true);

    for (const format of ['png', 'pdf']) {
      const response = await app.inject({
        method: 'GET',
        url: `${exportUrl('file')}?format=${format}&page=2`,
      });
      expect(response.statusCode).toBe(404);
    }
  });

  it('refuses a format or page it cannot render', async () => {
    for (const query of ['format=docx', 'format=png&page=0']) {
      const response = await app.inject({
        method: 'GET',
        url: `${exportUrl('file')}?${query}`,
      });
      expect(response.statusCode).toBe(422);
    }
  });
});

describe('GET /export/ministries/:ministryId/cycles/:cycleId/preview', () => {
  it('previews each PDF page as an SVG page of the same template', async () => {
    const pages = Number(
      /Pages:\s+(\d+)/.exec(poppler('pdfinfo', await readPdf()))?.[1],
    );

    for (let page = 1; page <= pages; page += 1) {
      const response = await readPreview({ page });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toBe(
        'application/json; charset=utf-8',
      );
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(svgSize(response.json().svg)).toEqual({
        width: 841.88976378,
        height: 595.275590551,
      });
    }
    expect((await readPreview({ page: pages + 1 })).statusCode).toBe(404);
  });

  it('reports with each page how many images the export makes, the PDF pages too', async () => {
    const pages = Number(
      /Pages:\s+(\d+)/.exec(poppler('pdfinfo', await readPdf()))?.[1],
    );
    const cards = await app.inject({
      method: 'GET',
      url: `${exportUrl('preview')}?format=png&layout=phone&page=1`,
    });

    expect(pages).toBe(1);
    for (const format of ['pdf', 'png'] as const) {
      for (let page = 1; page <= pages; page += 1) {
        expect((await readPreview({ format, page })).json().imageCount).toBe(
          pages,
        );
      }
    }
    expect(cards.json().imageCount).toBe(1);
  });

  it.each([
    'columns',
    'rows',
    'wall',
    'phone',
  ] as const)('reports as many images in %s as its PDF has pages', async (layout) => {
    const pdf = await app.inject({
      method: 'GET',
      url: `${exportUrl('file')}?format=pdf&layout=${layout}`,
    });
    const pages = Number(/Pages:\s+(\d+)/.exec(poppler('pdfinfo', pdf))?.[1]);
    const preview = await app.inject({
      method: 'GET',
      url: `${exportUrl('preview')}?format=png&layout=${layout}&page=1`,
    });

    expect(pages).toBeGreaterThan(0);
    expect(preview.json().imageCount).toBe(pages);
  });

  it('previews an image as the same A4 landscape page as the PDF', async () => {
    const pdf = svgSize((await readPreview()).json().svg);
    const image = svgSize((await readPreview({ format: 'png' })).json().svg);

    expect(image).toEqual(pdf);
  });

  it("draws the table and the cards in the Church's accent colour, the app's navy without one", async () => {
    const ACCENT = '#b45309';
    const APP_NAVY = 'fill="oklch(37.8% 0.09 -105)"';
    const cards = () =>
      app.inject({
        method: 'GET',
        url: `${exportUrl('preview')}?format=png&layout=phone&page=1`,
      });
    const before = [
      (await readPreview()).json().svg,
      (await cards()).json().svg,
    ];

    await db
      .update(church)
      .set({ accentColor: ACCENT })
      .where(eq(church.id, EXPORT_CHURCH_A));
    const after = [
      (await readPreview()).json().svg,
      (await cards()).json().svg,
    ];

    for (const svg of before) {
      expect(svg).toContain(APP_NAVY);
      expect(svg).not.toContain(ACCENT);
    }
    for (const svg of after) {
      expect(svg).toContain(`fill="${ACCENT}"`);
      expect(svg).not.toContain(APP_NAVY);
    }
  });

  it('refuses a page or format it cannot preview', async () => {
    for (const query of ['format=pdf&page=0', 'format=docx&page=1']) {
      const response = await app.inject({
        method: 'GET',
        url: `${exportUrl('preview')}?${query}`,
      });
      expect(response.statusCode).toBe(422);
    }
  });
});
