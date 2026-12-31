import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { event } from '@church/db';
import { TypstCliRenderer } from '@lunalabs/document-rendering';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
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
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { EventGroupController } from '@/modules/scheduling/api/controllers/event-group-controller';
import { ScheduleExportController } from '@/modules/scheduling/api/controllers/schedule-export-controller';
import { DbEventGroupManager } from '@/modules/scheduling/application/db-event-group-manager';
import { DbScheduleChangeReader } from '@/modules/scheduling/application/db-schedule-change-reader';
import { DbScheduleExportReader } from '@/modules/scheduling/application/db-schedule-export-reader';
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
import { buildEventTemplate } from '@/seeds/builders/planning';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import {
  pdfPayload,
  TEST_RENDER_TIMEOUT_MS,
} from '@/tests/test-support/export-render';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import {
  EXPORT_CHURCH_A,
  EXPORT_CHURCH_B,
  type ExportPersona,
  type ScheduleExportFixture,
  seedScheduleExport,
  seedTallBands,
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
const eventTemplateRepository = new DrizzleEventTemplateRepository({ db });

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const ministrySchedulingSettingsRepository =
    new DrizzleMinistrySchedulingSettingsRepository({ db });
  const eventGroupRepository = new DrizzleEventGroupRepository({
    db,
    ministrySchedulingSettingsRepository,
  });
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const sessionGateway = testSessionGateway();
  const authorityGuard = new AuthorityGuard({
    manager: new DbAuthorityManager({
      permissionCatalog,
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      scopeRepository: {} as never,
      ministryRepository,
    }),
  });
  const groups = new EventGroupController({
    eventGroupManager: new DbEventGroupManager({
      eventGroupRepository,
      ministryRepository,
      ministrySchedulingSettingsRepository,
      unitOfWork,
    }),
    activeChurchResolver: activeChurchResolver as never,
    sessionGateway,
    authorityGuard,
  });
  const exports = new ScheduleExportController({
    scheduleExportReader: new DbScheduleExportReader({
      scheduleExportRepository: new DrizzleScheduleExportRepository({ db }),
      eventGroupRepository,
      scheduleChangeReader: new DbScheduleChangeReader({
        assignmentRepository: new DrizzleAssignmentRepository({ db }),
        participationRepository: new DrizzleMinistryParticipationRepository({
          db,
        }),
        roleRepository: new DrizzleRoleRepository({ db }),
        shiftRepository: new DrizzleShiftRepository({ db }),
      }),
      unitOfWork,
      typstRenderer: new TypstCliRenderer({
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
      }),
    }),
    activeChurchResolver: activeChurchResolver as never,
    sessionGateway,
    authorityGuard,
  });
  await app.register(
    async (instance) => {
      for (const controller of [groups, exports]) {
        instance.register(controller.registerRoutes.bind(controller), {
          prefix: controller.prefix,
        });
      }
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

let fixture: ScheduleExportFixture;
let templates: Record<'familia' | 'quarta' | 'ensaio' | 'ceia', string>;

/** Church templates; the fixture's Events link to Família and Quarta by title. */
async function seedTemplates() {
  const build = async (name: string) =>
    (
      await buildEventTemplate({
        db,
        churchId: EXPORT_CHURCH_A,
        name,
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [],
      })
    ).template.id;
  const familia = await build('Culto da Família');
  const quarta = await build('Culto de Quarta');
  const ensaio = await build('Ensaio');
  const ceia = await build('Santa Ceia');
  for (const [title, id] of [
    ['Culto da Família', familia],
    ['Culto de Quarta', quarta],
  ] as const) {
    await db
      .update(event)
      .set({ sourceTemplateId: id })
      .where(eq(event.title, title));
  }
  return { familia, quarta, ensaio, ceia };
}

beforeEach(async () => {
  vi.resetAllMocks();
  setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
  await resetSchedulingPhase3Db();
  fixture = await seedScheduleExport();
  templates = await seedTemplates();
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

interface SavedGroup {
  name: string;
  templateIds: string[];
}

interface SaveInput {
  groups: SavedGroup[];
  catchAllName?: string | null;
  ministryId?: string;
}

function groupsUrl(ministryId = fixture.kidsId) {
  return `/api/v1/ministries/${ministryId}/event-groups`;
}

function readGroups(ministryId?: string) {
  return app.inject({ method: 'GET', url: groupsUrl(ministryId) });
}

function saveGroups({ groups, catchAllName = null, ministryId }: SaveInput) {
  return app.inject({
    method: 'PUT',
    url: groupsUrl(ministryId),
    payload: { groups, catchAllName },
  });
}

function readExport(cycleId = fixture.octoberId) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/data`,
  });
}

interface ExportEventSummary {
  startDay: string;
  title: string;
}

interface ExportGroupSummary {
  kind: string;
  name: string | null;
  events: ExportEventSummary[];
}

/** Each group of the one part with its Events' day and title. */
async function exportedGroups(cycleId?: string) {
  const response = await readExport(cycleId);
  expect(response.statusCode).toBe(200);
  const [part] = response.json().parts as { groups: ExportGroupSummary[] }[];
  return part?.groups.map((group) => ({
    kind: group.kind,
    name: group.name,
    events: group.events.map(
      (exported) => `${exported.startDay} ${exported.title}`,
    ),
  }));
}

const TEMPLATE_LIST = () => [
  { id: templates.familia, name: 'Culto da Família' },
  { id: templates.quarta, name: 'Culto de Quarta' },
  { id: templates.ensaio, name: 'Ensaio' },
  { id: templates.ceia, name: 'Santa Ceia' },
];

describe('Event groups of a Ministry', () => {
  it('lets the Ministry leader and a ChurchAdmin read them', async () => {
    for (const persona of ['leader', 'admin'] as const) {
      signIn(persona);
      const response = await readGroups();
      expect(response.statusCode).toBe(200);
    }
  });

  it('refuses a volunteer and a plain member, then another Ministry and Church', async () => {
    for (const persona of ['volunteer', 'member'] as const) {
      signIn(persona);
      expect((await readGroups()).statusCode).toBe(403);
      expect((await saveGroups({ groups: [] })).statusCode).toBe(403);
    }
    signIn('otherLeader');
    expect((await readGroups()).statusCode).toBe(404);
    expect((await saveGroups({ groups: [] })).statusCode).toBe(404);
    signIn('admin');
    expect((await readGroups(fixture.foreignMinistryId)).statusCode).toBe(404);
  });

  it('starts as one plain list, offering every Church template', async () => {
    const response = await readGroups();
    expect(response.json()).toEqual({
      groups: [],
      catchAllName: null,
      templates: TEMPLATE_LIST(),
    });
  });

  it('saves and reads back the whole ordered list and the catch-all name', async () => {
    const saved = await saveGroups({
      groups: [
        { name: 'Quartas', templateIds: [templates.quarta] },
        { name: 'Domingos', templateIds: [templates.ceia, templates.familia] },
      ],
      catchAllName: 'Especiais',
    });
    expect(saved.statusCode).toBe(200);
    const expected = {
      groups: [
        {
          name: 'Quartas',
          templates: [{ id: templates.quarta, name: 'Culto de Quarta' }],
        },
        {
          name: 'Domingos',
          templates: [
            { id: templates.ceia, name: 'Santa Ceia' },
            { id: templates.familia, name: 'Culto da Família' },
          ],
        },
      ],
      catchAllName: 'Especiais',
      templates: TEMPLATE_LIST(),
    };
    expect(saved.json()).toEqual(expected);
    expect((await readGroups()).json()).toEqual(expected);
  });

  it('keeps the last save, and an empty list returns to one plain list', async () => {
    await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [templates.familia] },
        { name: 'Quartas', templateIds: [templates.quarta] },
      ],
      catchAllName: 'Especiais',
    });
    signIn('admin');
    await saveGroups({
      groups: [{ name: 'Quartas e mais', templateIds: [templates.quarta] }],
    });
    expect((await readGroups()).json()).toMatchObject({
      groups: [
        {
          name: 'Quartas e mais',
          templates: [{ id: templates.quarta, name: 'Culto de Quarta' }],
        },
      ],
      catchAllName: null,
    });
    await saveGroups({ groups: [] });
    expect((await readGroups()).json()).toMatchObject({ groups: [] });
  });

  it('moves a template to its new group, never holding it twice', async () => {
    await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [templates.familia] },
        { name: 'Quartas', templateIds: [templates.quarta] },
      ],
    });
    await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [] },
        { name: 'Quartas', templateIds: [templates.quarta, templates.familia] },
      ],
    });
    expect((await readGroups()).json().groups).toEqual([
      { name: 'Domingos', templates: [] },
      {
        name: 'Quartas',
        templates: [
          { id: templates.quarta, name: 'Culto de Quarta' },
          { id: templates.familia, name: 'Culto da Família' },
        ],
      },
    ]);
    const twice = await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [templates.familia] },
        { name: 'Quartas', templateIds: [templates.familia] },
      ],
    });
    expect(twice.statusCode).toBe(422);
  });

  it('refuses a blank group name and a template of another Church', async () => {
    const blank = await saveGroups({
      groups: [{ name: '  ', templateIds: [] }],
    });
    expect(blank.statusCode).toBe(422);
    const foreign = (
      await buildEventTemplate({
        db,
        churchId: EXPORT_CHURCH_B,
        name: 'Foreign',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [],
      })
    ).template.id;
    const refused = await saveGroups({
      groups: [{ name: 'Domingos', templateIds: [foreign] }],
    });
    expect(refused.statusCode).toBe(404);
    expect((await readGroups()).json().groups).toEqual([]);
  });

  it('drops a deleted template from its group', async () => {
    await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [templates.familia, templates.ceia] },
      ],
    });
    await eventTemplateRepository.delete({
      churchId: ChurchId.from(EXPORT_CHURCH_A),
      templateId: EventTemplateId.from(templates.familia),
    });
    expect((await readGroups()).json().groups).toEqual([
      {
        name: 'Domingos',
        templates: [{ id: templates.ceia, name: 'Santa Ceia' }],
      },
    ]);
  });
});

describe('Event groups in the export', () => {
  it('exports one plain list in date order without groups', async () => {
    expect(await exportedGroups()).toEqual([
      {
        kind: 'list',
        name: null,
        events: [
          '2026-10-04 Culto da Família',
          '2026-10-07 Culto de Quarta',
          '2026-10-11 Culto da Família',
          '2026-10-14 Culto de Quarta',
          '2026-10-24 Retiro',
        ],
      },
    ]);
  });

  it('exports each group in order, the catch-all last, empty groups left out', async () => {
    await saveGroups({
      groups: [
        { name: 'Ensaios', templateIds: [templates.ensaio] },
        { name: 'Domingos', templateIds: [templates.familia] },
      ],
    });
    expect(await exportedGroups()).toEqual([
      {
        kind: 'group',
        name: 'Domingos',
        events: ['2026-10-04 Culto da Família', '2026-10-11 Culto da Família'],
      },
      {
        kind: 'catchAll',
        name: null,
        events: [
          '2026-10-07 Culto de Quarta',
          '2026-10-14 Culto de Quarta',
          '2026-10-24 Retiro',
        ],
      },
    ]);
  });

  it('names the catch-all as renamed and leaves it out when every Event is grouped', async () => {
    await saveGroups({
      groups: [
        { name: 'Domingos', templateIds: [templates.familia] },
        { name: 'Quartas', templateIds: [templates.quarta] },
      ],
      catchAllName: 'Especiais',
    });
    const groups = await exportedGroups();
    expect(groups?.map((group) => [group.kind, group.name])).toEqual([
      ['group', 'Domingos'],
      ['group', 'Quartas'],
      ['catchAll', 'Especiais'],
    ]);
    await db
      .update(event)
      .set({ sourceTemplateId: templates.familia })
      .where(eq(event.title, 'Retiro'));
    expect(
      (await exportedGroups())?.map((group) => [group.kind, group.name]),
    ).toEqual([
      ['group', 'Domingos'],
      ['group', 'Quartas'],
    ]);
  });

  it("sends a deleted template's Events to the catch-all, older Cycles included", async () => {
    await saveGroups({
      groups: [{ name: 'Domingos', templateIds: [templates.familia] }],
    });
    expect((await exportedGroups(fixture.novemberId))?.[0]?.kind).toBe('group');
    await eventTemplateRepository.delete({
      churchId: ChurchId.from(EXPORT_CHURCH_A),
      templateId: EventTemplateId.from(templates.familia),
    });
    for (const cycleId of [fixture.octoberId, fixture.novemberId]) {
      const groups = await exportedGroups(cycleId);
      expect(groups?.map((group) => group.kind)).toEqual(['catchAll']);
    }
  });

  it('runs every service in date and time order, never drawing Event group bars', async () => {
    await saveGroups({
      groups: [{ name: 'Domingos', templateIds: [templates.familia] }],
    });
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.octoberId}/file?format=pdf`,
      cookies: { [appConfig.localeCookieName]: 'pt-BR' },
    });
    const text = pdfText(pdfPayload(response), { raw: true });
    const at = ['4 out', '7 out', '11 out', '14 out', '24 out'].map((day) =>
      text.indexOf(day),
    );

    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((left, right) => left - right)).toEqual(at);
    // Event groups only feed Separar.
    expect(text).not.toContain('Domingos');
    expect(text).not.toContain('Outros');
  });

  it('ends an image only between Role rows, repeating the date header', async () => {
    const { cycleId } = await seedTallBands({
      ministryId: fixture.kidsId,
      sundayTemplateId: templates.familia,
    });
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/file?format=pdf`,
      cookies: { [appConfig.localeCookieName]: 'pt-BR' },
    });
    const pages = pdfPages(pdfPayload(response));

    expect(pages).toHaveLength(2);
    for (const [index, page] of pages.entries()) {
      // Every image repeats the header, its dates and "n / total".
      expect(page).toMatch(
        /^Kids Fevereiro 2027 · 01\/02\/2027 – 28\/02\/2027 \d ?\/ ?2 dom 7 fev – sáb 13 fev /,
      );
      expect(page).toMatch(new RegExp(`^Kids .* ${index + 1} ?/ ?2 `));
      // The date header repeats: the three Sunday blocks and the one-off Retiro.
      expect(page).toMatch(
        /DOM 7 fev DOM 7 fev DOM 7 fev SÁB 13 fev 09h00–12h00 14h00–17h00 18h00–21h00 08h00–12h00/,
      );
    }
    // Sala 1–5 fit the first image; Sala 6's row moves to the next one whole.
    for (const sala of [1, 2, 3, 4, 5]) {
      expect(pages[0]).toContain(`Sala ${sala} `);
    }
    expect(pages[0]).not.toContain('Sala 6');
    expect(pages[1]).toMatch(/ Sala 6 /);
    expect(pages[1]).not.toMatch(/Sala [1-5] /);
    // Nobody is cut: 20 in Manhã, 28 in Tarde, 48 in Noite and 48 in Retiro,
    // Sala 6's 8 in Noite and 8 in Retiro on the second image.
    expect(pages.join(' ').match(/Conceição/g)).toHaveLength(144);
    expect(pages[1]?.match(/Conceição/g)).toHaveLength(16);
  });

  it('downloads each of those images as a 1600×1131 PNG named part N of M', async () => {
    const { cycleId } = await seedTallBands({
      ministryId: fixture.kidsId,
      sundayTemplateId: templates.familia,
    });
    const image = (page: number) =>
      app.inject({
        method: 'GET',
        url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/file?format=png&page=${page}`,
        cookies: { [appConfig.localeCookieName]: 'pt-BR' },
      });

    for (const page of [1, 2]) {
      const response = await image(page);
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-disposition']).toContain(
        `filename="Escala - Kids - Fevereiro 2027 - parte ${page} de 2.png"`,
      );
      const png = response.rawPayload;
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
        1600, 1131,
      ]);
    }
    expect((await image(3)).statusCode).toBe(404);
  });

  it("carries a cancelled service's strip onto every image its table reaches", async () => {
    const { cycleId } = await seedTallBands({
      ministryId: fixture.kidsId,
      sundayTemplateId: templates.familia,
      withCancellations: true,
    });
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/file?format=pdf`,
      cookies: { [appConfig.localeCookieName]: 'pt-BR' },
    });
    const pages = pdfPages(pdfPayload(response), { raw: true });

    expect(pages).toHaveLength(2);
    for (const page of pages) {
      // The cancelled Sunday and the 21 fev Noite block, each in its date
      // order: the Noite strip stays after that day's Tarde.
      expect(page).toMatch(
        /SÁB 13 fev .*DOM 14 fev Cancelado .*DOM 21 fev .*14h00–17h00 .*DOM 21 fev Cancelado/,
      );
      expect(page.match(/Cancelado/g)).toHaveLength(2);
    }
  });
});

interface PdfTextOptions {
  /** pdftotext in content order: a cell's words stay together. */
  raw?: boolean;
}

/** Each page's text, whitespace collapsed. */
function pdfPages(pdf: Buffer, { raw = false }: PdfTextOptions = {}) {
  return pdfText(pdf, { raw, collapse: false })
    .split('\f')
    .slice(0, -1)
    .map((page) => page.replace(/\s+/g, ' ').trim());
}

interface PdfTextReadOptions extends PdfTextOptions {
  collapse?: boolean;
}

function pdfText(
  pdf: Buffer,
  { raw = false, collapse = true }: PdfTextReadOptions = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'event-groups-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  const text = execFileSync(
    'pdftotext',
    [raw ? '-raw' : '-layout', path, '-'],
    {
      encoding: 'utf8',
    },
  );
  return collapse ? text.replace(/\s+/g, ' ') : text;
}
