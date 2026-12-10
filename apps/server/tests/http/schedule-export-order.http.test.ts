import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { event } from '@church/db';
import { parseInstant, resetClock, setTestClock } from '@church/time';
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
import { ChurchId, MinistryId } from '@/domain/branded-ids';
import { DrizzleEventGroupRepository } from '@/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories/drizzle-unit-of-work';
import type { FastifyTypedInstance } from '@/main/fastify/types';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { buildScheduleExportApp } from '@/tests/test-support/schedule-export-app';
import {
  EXPORT_CHURCH_A,
  type ScheduleExportFixture,
  seedHugeSector,
  seedScheduleExport,
} from '@/tests/test-support/schedule-export-fixture';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const db = schedulingTestDb;
const activeChurchResolver = { resolve: vi.fn() };

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await buildScheduleExportApp({ activeChurchResolver });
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
  const { userId, volunteerId } = fixture.personas.leader;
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
});

afterEach(() => {
  resetClock();
});

/** Saves Domingos (the Família template) as the Kids Ministry's one group. */
async function saveDomingos() {
  const { template } = await buildEventTemplate({
    db,
    churchId: EXPORT_CHURCH_A,
    name: 'Culto da Família',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [],
  });
  await db
    .update(event)
    .set({ sourceTemplateId: template.id })
    .where(eq(event.title, 'Culto da Família'));
  await new DrizzleUnitOfWork({ db }).run((tx) =>
    new DrizzleEventGroupRepository({ db }).replaceSetup({
      churchId: ChurchId.from(EXPORT_CHURCH_A),
      ministryId: MinistryId.from(fixture.kidsId),
      groups: [{ name: 'Domingos', templateIds: [template.id] }],
      catchAllName: null,
      tx,
    }),
  );
}

type Route = 'data' | 'file' | 'preview';

function get(kind: Route, query: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.octoberId}/${kind}?${query}`,
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
}

interface DataService {
  startDay: string;
  title: string;
  cancelled: boolean;
  startTime: string | null;
  group: { kind: string; name: string | null } | null;
  groupStart: boolean;
}

interface DataGroup {
  kind: string;
  name: string | null;
  events: { startDay: string; title: string }[];
}

interface DataPart {
  groups: DataGroup[];
  services: DataService[];
}

/** A service as one line: its day, its time or "cancelled", its title, its group. */
function serviceLine(service: DataService): string {
  const when = service.cancelled ? 'cancelled' : service.startTime;
  const group = service.group
    ? ` [${service.group.kind} ${service.group.name}${service.groupStart ? ', start' : ''}]`
    : '';
  return `${service.startDay} ${when} ${service.title}${group}`;
}

/** Each part's services as lines. */
async function services(query: string): Promise<string[][]> {
  const response = await get('data', query);
  expect(response.statusCode).toBe(200);
  return (response.json().parts as DataPart[]).map((part) =>
    part.services.map(serviceLine),
  );
}

/** Each part's groups, their Events as "day title": what the workbook lists in order. */
async function groups(query: string) {
  const response = await get('data', query);
  expect(response.statusCode).toBe(200);
  return (response.json().parts as DataPart[]).map((part) =>
    part.groups.map(({ kind, name, events }) => ({
      kind,
      name,
      events: events.map(
        (exported) => `${exported.startDay} ${exported.title}`,
      ),
    })),
  );
}

/** The PDF's text, page by page, whitespace collapsed. */
function pdfPages(pdf: Buffer): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-order-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  return execFileSync('pdftotext', ['-layout', path, '-'], {
    encoding: 'utf8',
  })
    .split('\f')
    .map((page) => page.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

interface PdfWord {
  text: string;
  x: number;
  y: number;
}

/** Every word of the PDF's first page with its top-left corner. */
function pdfWords(pdf: Buffer): PdfWord[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-order-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  const html = execFileSync('pdftotext', ['-bbox', '-l', '1', path, '-'], {
    encoding: 'utf8',
  });
  return [
    ...html.matchAll(
      /<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)<\/word>/g,
    ),
  ].map(([, x, y, text]) => ({ text: text ?? '', x: Number(x), y: Number(y) }));
}

/** The topmost word reading `text`. */
function topmost(words: PdfWord[], text: string): PdfWord {
  const [first] = words
    .filter((word) => word.text === text)
    .sort((left, right) => left.y - right.y);
  expect(first, text).toBeDefined();
  return first as PdfWord;
}

/** The words, each at its topmost place from the `anchor` word down, from left to right. */
function leftToRight(
  words: PdfWord[],
  anchor: string,
  texts: string[],
): string[] {
  const { y } = topmost(words, anchor);
  const below = words.filter((word) => word.y >= y);
  return texts
    .map((text) => topmost(below, text))
    .sort((left, right) => left.x - right.x)
    .map((word) => word.text);
}

/** The PDF's text page by page in content order, whitespace collapsed. */
function rawPages(pdf: Buffer): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-order-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  return execFileSync('pdftotext', ['-raw', path, '-'], { encoding: 'utf8' })
    .split('\f')
    .map((page) => page.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** How many times `text` is written on the page. */
function count(page: string, text: string): number {
  return page.split(text).length - 1;
}

/** A PNG's size in pixels, from its IHDR chunk. */
function pngSize(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('Ordenar in the export data', () => {
  it('keeps date and time order by default, with no group on any service', async () => {
    await saveDomingos();
    const byDate = [
      [
        '2026-10-04 09:00 Culto da Família',
        '2026-10-07 19:30 Culto de Quarta',
        '2026-10-11 cancelled Culto da Família',
        '2026-10-14 cancelled Culto de Quarta',
        '2026-10-24 08:00 Retiro',
      ],
    ];

    expect(await services('')).toEqual(byDate);
    expect(await services('order=date')).toEqual(byDate);
  });

  it('runs the services group by group, the catch-all last, by date inside each', async () => {
    await saveDomingos();

    expect(await services('order=group')).toEqual([
      [
        '2026-10-04 09:00 Culto da Família [group Domingos, start]',
        '2026-10-11 cancelled Culto da Família [group Domingos]',
        '2026-10-07 19:30 Culto de Quarta [catchAll null, start]',
        '2026-10-14 cancelled Culto de Quarta [catchAll null]',
        '2026-10-24 08:00 Retiro [catchAll null]',
      ],
    ]);
  });

  it("lists the Events, as the workbook reads them, in one date-ordered list by date and in the Ministry's groups by group", async () => {
    await saveDomingos();

    expect(await groups('order=date')).toEqual([
      [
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
      ],
    ]);
    expect(await groups('order=group')).toEqual([
      [
        {
          kind: 'group',
          name: 'Domingos',
          events: [
            '2026-10-04 Culto da Família',
            '2026-10-11 Culto da Família',
          ],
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
      ],
    ]);
  });

  it('keeps date order without Event groups', async () => {
    expect(await services('order=group')).toEqual([
      [
        '2026-10-04 09:00 Culto da Família',
        '2026-10-07 19:30 Culto de Quarta',
        '2026-10-11 cancelled Culto da Família',
        '2026-10-14 cancelled Culto de Quarta',
        '2026-10-24 08:00 Retiro',
      ],
    ]);
  });

  it("orders each week's part by group, leaving the parts as they are", async () => {
    await saveDomingos();
    const weeks = async (query: string) =>
      ((await get('data', query)).json().parts as { week: unknown }[]).map(
        (part) => part.week,
      );

    expect(await services('split=week&order=group')).toEqual([
      ['2026-10-04 09:00 Culto da Família [group Domingos, start]'],
      [
        '2026-10-11 cancelled Culto da Família [group Domingos, start]',
        '2026-10-07 19:30 Culto de Quarta [catchAll null, start]',
      ],
      ['2026-10-14 cancelled Culto de Quarta [catchAll null, start]'],
      ['2026-10-24 08:00 Retiro [catchAll null, start]'],
    ]);
    expect(await weeks('split=week&order=group')).toEqual(
      await weeks('split=week'),
    );
  });

  it.each([
    'order=month',
    'order=group&split=group',
    'order=group&split=week,group',
  ])('refuses %s in every read', async (query) => {
    await saveDomingos();

    expect((await get('data', query)).statusCode).toBe(422);
    expect((await get('file', `format=pdf&${query}`)).statusCode).toBe(422);
    expect((await get('preview', `format=png&${query}`)).statusCode).toBe(422);
  });
});

describe('Ordenar in the files', () => {
  it('draws the services group by group in Datas em colunas, each group named over its run', async () => {
    await saveDomingos();
    const response = await get('file', 'format=pdf&order=group');

    expect(response.statusCode).toBe(200);
    expect(pdfPages(response.rawPayload)).toHaveLength(1);
    // From the band down: the date header's days in group order, each
    // group's name where its run starts.
    expect(
      leftToRight(pdfWords(response.rawPayload), 'Domingos', [
        '4',
        '11',
        '7',
        '14',
        '24',
        'Domingos',
        'Outros',
      ]),
    ).toEqual(['Domingos', '4', '11', 'Outros', '7', '14', '24']);
  });

  it('repeats the band of the group in progress on every image it runs onto', async () => {
    await saveDomingos();
    // December holds no Domingos: its services are all the catch-all's.
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06', '2026-12-13'],
      shifts: 1,
      roles: [{ name: 'Recepção', people: 90 }],
    });
    const pdf = async (order: string) =>
      pdfPages(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.decemberId}/file?format=pdf&order=${order}`,
            cookies: { [appConfig.localeCookieName]: 'pt-BR' },
          })
        ).rawPayload,
      );

    const pages = await pdf('group');
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page).toContain(' Outros ');
    expect((await pdf('date')).join(' ')).not.toContain('Outros');
  });

  it('names no group by date', async () => {
    await saveDomingos();
    const [page = ''] = pdfPages(
      (await get('file', 'format=pdf&order=date')).rawPayload,
    );

    expect(page).not.toContain('Domingos');
    expect(page).not.toContain('Outros');
  });

  it('lets two short groups share one image, where Separar por grupo makes one each', async () => {
    await saveDomingos();
    const images = async (query: string) =>
      (await get('preview', `format=png&${query}`)).json().imageCount;

    expect(await images('order=group')).toBe(1);
    expect(await images('order=date')).toBe(1);
    expect(await images('split=group')).toBe(2);
  });

  it('leaves file names as they are', async () => {
    await saveDomingos();
    const name = async (query: string) =>
      (await get('file', `format=pdf&per=part&split=week&${query}`)).headers[
        'content-disposition'
      ];

    expect(await name('order=group')).toBe(await name('order=date'));
  });
});

describe.each([
  'wall',
  'phone',
] as const)('Ordenar in the card layouts (layout=%s)', (layout) => {
  const read = (cycleId: string, query: string, page = 1) =>
    app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/file?layout=${layout}&${query}&page=${page}`,
      cookies: { [appConfig.localeCookieName]: 'pt-BR' },
    });

  it("labels each group's first card with the group's name, once", async () => {
    await saveDomingos();
    const response = await read(fixture.octoberId, 'format=pdf&order=group');

    expect(response.statusCode).toBe(200);
    const pages = rawPages(response.rawPayload);
    expect(pages).toHaveLength(1);
    const [page = ''] = pages;
    expect(page).toContain('Domingos DOM 4 out');
    expect(page).toContain('Outros QUA 7 out');
    expect(count(page, 'Domingos')).toBe(1);
    expect(count(page, 'Outros')).toBe(1);
  });

  it('names no group by date', async () => {
    await saveDomingos();
    const [page = ''] = rawPages(
      (await read(fixture.octoberId, 'format=pdf&order=date')).rawPayload,
    );

    expect(page).not.toContain('Domingos');
    expect(page).not.toContain('Outros');
  });

  it('starts every image that continues a group with its label', async () => {
    await saveDomingos();
    // December holds no Domingos: its services are all the catch-all's.
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06', '2026-12-13'],
      shifts: 1,
      // The Mural holds five columns of names an image.
      roles: [{ name: 'Recepção', people: layout === 'wall' ? 300 : 90 }],
    });
    const pages = rawPages(
      (await read(fixture.decemberId, 'format=pdf&order=group')).rawPayload,
    );

    // Each image's number, then the card or piece it starts with: the
    // group's label always heads it.
    const heads = pages.map(
      (page) =>
        page.match(
          /\d+ \/ \d+ (?:Outros )?DOM \d+ dez 08h00–08h59(?: continuação)?/,
        )?.[0],
    );
    expect(heads).toEqual(
      layout === 'wall'
        ? [
            '1 / 3 Outros DOM 6 dez 08h00–08h59',
            '2 / 3 Outros DOM 6 dez 08h00–08h59 continuação',
            '3 / 3 Outros DOM 13 dez 08h00–08h59 continuação',
          ]
        : [
            '1 / 4 Outros DOM 6 dez 08h00–08h59',
            '2 / 4 Outros DOM 6 dez 08h00–08h59 continuação',
            '3 / 4 Outros DOM 13 dez 08h00–08h59',
            '4 / 4 Outros DOM 13 dez 08h00–08h59 continuação',
          ],
    );
    for (const page of pages) expect(count(page, 'Outros')).toBe(1);
    if (layout !== 'phone') return;
    for (let page = 1; page <= pages.length; page += 1) {
      const png = await read(
        fixture.decemberId,
        'format=png&order=group',
        page,
      );
      expect(png.statusCode).toBe(200);
      const { width, height } = pngSize(png.rawPayload);
      expect(width).toBe(1080);
      expect(height).toBeLessThanOrEqual(1600);
    }
  });
});
