import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { event } from '@church/db';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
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
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { buildEventTemplate } from '@/seeds/builders/planning';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { pdfPayload } from '@/tests/test-support/export-render';
import { buildScheduleExportApp } from '@/tests/test-support/schedule-export-app';
import {
  EXPORT_CHURCH_A,
  type ScheduleExportFixture,
  seedHugeSector,
  seedScheduleExport,
  seedSectorServices,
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
    new DrizzleEventGroupRepository({
      db,
      ministrySchedulingSettingsRepository:
        new DrizzleMinistrySchedulingSettingsRepository({ db }),
    }).replaceSetup({
      churchId: ChurchId.from(EXPORT_CHURCH_A),
      ministryId: MinistryId.from(fixture.kidsId),
      groups: [{ name: 'Domingos', templateIds: [template.id] }],
      catchAllName: null,
      tx,
    }),
  );
  return template.id;
}

/** Saves Domingos and puts December's services on `days` in it: the rest go to the catch-all. */
async function saveDecemberDomingos(days: string[]) {
  const templateId = await saveDomingos();
  const december = await db
    .select({ id: event.id, start: event.start })
    .from(event)
    .where(eq(event.cycleId, fixture.decemberId));
  for (const { id, start } of december) {
    if (!days.includes(start.toISOString().slice(0, 10))) continue;
    await db
      .update(event)
      .set({ sourceTemplateId: templateId })
      .where(eq(event.id, id));
  }
}

/** The December rows PDF's text, page by page. */
async function decemberRows(query: string): Promise<string[]> {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.decemberId}/file?format=pdf&layout=rows&${query}`,
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
  expect(response.statusCode).toBe(200);
  return pdfPages(response);
}

type Route = 'data' | 'file' | 'preview';

function get(kind: Route, query: string) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.octoberId}/${kind}?${query}`,
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
}

/** The PDF's text, page by page, whitespace collapsed. */
function pdfPages(response: LightMyRequestResponse): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-together-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
  return execFileSync('pdftotext', ['-layout', path, '-'], {
    encoding: 'utf8',
  })
    .split('\f')
    .map((page) => page.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** The PDF's text lines as laid out on the page, all pages. */
function layoutLines(response: LightMyRequestResponse): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-together-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
  return execFileSync('pdftotext', ['-layout', path, '-'], {
    encoding: 'utf8',
  }).split('\n');
}

/** The PDF's text page by page in content order, whitespace collapsed. */
function rawPages(response: LightMyRequestResponse): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-together-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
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

describe('Juntas in the files', () => {
  it('runs the parts one after another in Datas em colunas, each named over its columns', async () => {
    await saveDomingos();
    const response = await get('file', 'format=pdf&split=group');

    expect(response.statusCode).toBe(200);
    const pages = rawPages(response);
    expect(pages).toHaveLength(1);
    // Domingos' table under its band, then Outros' table under its own.
    expect(pages[0]).toMatch(
      / Domingos DOM 4 out .* Outros QUA 7 out .* QUA 14 out .* SÁB 24 out/,
    );
    expect(count(pages[0] ?? '', 'Domingos')).toBe(1);
    expect(count(pages[0] ?? '', 'Outros')).toBe(1);
  });

  it('sets a part that fits beside the one before it as a table of its own on the same row', async () => {
    await saveDomingos();
    const response = await get('file', 'format=pdf&split=group');
    const lines = layoutLines(response);

    // Laid out as printed, both bands and both first dates share a line.
    expect(lines.some((line) => /Domingos\s+Outros/.test(line))).toBe(true);
    expect(lines.some((line) => /DOM\s+4 out.*QUA\s+7 out/.test(line))).toBe(
      true,
    );
  });

  it('repeats the band of the part in progress on every image it runs onto', async () => {
    await saveDomingos();
    // December holds no Domingos: its services are all the catch-all's.
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06', '2026-12-13'],
      shifts: 1,
      roles: [{ name: 'Recepção', people: 90 }],
    });
    const pdf = async (query: string) =>
      pdfPages(
        await app.inject({
          method: 'GET',
          url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.decemberId}/file?format=pdf&${query}`,
          cookies: { [appConfig.localeCookieName]: 'pt-BR' },
        }),
      );

    const pages = await pdf('split=group');
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page).toContain(' Outros ');
    expect((await pdf('split=none')).join(' ')).not.toContain('Outros');
  });

  it('names no part when the parts each start an image or are not cut', async () => {
    await saveDomingos();
    const [page = ''] = pdfPages(await get('file', 'format=pdf&split=none'));

    expect(page).not.toContain('Domingos');
    expect(page).not.toContain('Outros');
  });

  it('lets two short parts share one image, where a page per part makes one each', async () => {
    await saveDomingos();
    const images = async (query: string) =>
      (await get('preview', `format=png&${query}`)).json().imageCount;

    expect(await images('split=group')).toBe(1);
    expect(await images('split=group&per=together')).toBe(1);
    expect(await images('split=none')).toBe(1);
    expect(await images('split=group&per=export')).toBe(2);
  });

  it('names each part in Datas em linhas on a row before its first service', async () => {
    await saveDomingos();
    const rows = async (query: string) =>
      pdfPages(await get('file', `format=pdf&layout=rows&${query}`));

    const pages = await rows('split=group');
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatch(
      / Berçário Maternal Domingos DOM 4 out .* DOM 11 out .* Outros QUA 7 out .* QUA 14 out .* SÁB 24 out/,
    );
    expect((await rows('split=none')).join(' ')).not.toMatch(/Domingos|Outros/);
  });

  it('names the parts in every set of 5 Sectors of Datas em linhas', async () => {
    await seedSectorServices({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-02', '2026-12-06', '2026-12-09', '2026-12-13'],
      shifts: 1,
      sectors: 7,
      perSector: 1,
    });
    await saveDecemberDomingos(['2026-12-06', '2026-12-13']);

    const pages = await decemberRows('split=group');
    expect(pages).toHaveLength(1);
    // Each part runs Sala 01–05 then Sala 06–07 through its dates, each set
    // under the part's label, before the next part starts.
    expect(pages[0]).toMatch(
      /Sala 01 .* Sala 05 Domingos DOM 6 dez .* DOM 13 dez .* Sala 06 Sala 07 Domingos DOM 6 dez .* DOM 13 dez .* Sala 01 .* Sala 05 Outros QUA 2 dez .* QUA 9 dez .* Sala 06 Sala 07 Outros QUA 2 dez .* QUA 9 dez/,
    );
  });

  it('moves a label that would end an image to the next, with its first service', async () => {
    const days = Array.from(
      { length: 14 },
      (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`,
    );
    await seedSectorServices({
      fixture,
      cycleId: fixture.decemberId,
      days,
      shifts: 1,
      sectors: 1,
      perSector: 5,
    });
    // Domingos fills the first image, leaving room for a label row only.
    await saveDecemberDomingos(days.slice(0, 8));

    const pages = await decemberRows('split=group');
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatch(
      / Professor Domingos TER 1 dez .* SEG 7 dez .* TER 8 dez /,
    );
    expect(pages[0]).not.toContain('Outros');
    expect(pages[1]).toMatch(/ Professor Outros QUA 9 dez /);
  });

  it('starts an image that continues a part with its label in Datas em linhas', async () => {
    await seedSectorServices({
      fixture,
      cycleId: fixture.decemberId,
      days: Array.from(
        { length: 14 },
        (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`,
      ),
      shifts: 1,
      sectors: 1,
      perSector: 5,
    });
    await saveDecemberDomingos([]);

    const pages = await decemberRows('split=group');
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatch(/ Professor Outros TER 1 dez /);
    expect(pages[1]).toMatch(/ Professor Outros \S+ \d+ dez /);
    expect((await decemberRows('split=none')).join(' ')).not.toContain(
      'Outros',
    );
  });
});

describe.each([
  'wall',
  'phone',
] as const)('Juntas in the card layouts (layout=%s)', (layout) => {
  const read = (cycleId: string, query: string, page = 1) =>
    app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId}/file?layout=${layout}&${query}&page=${page}`,
      cookies: { [appConfig.localeCookieName]: 'pt-BR' },
    });

  it("labels each part's first card with the part's name, once", async () => {
    await saveDomingos();
    const response = await read(fixture.octoberId, 'format=pdf&split=group');

    expect(response.statusCode).toBe(200);
    const pages = rawPages(response);
    expect(pages).toHaveLength(1);
    const [page = ''] = pages;
    expect(page).toContain('Domingos DOM 4 out');
    expect(page).toContain('Outros QUA 7 out');
    expect(count(page, 'Domingos')).toBe(1);
    expect(count(page, 'Outros')).toBe(1);
  });

  it('names no part when the export is not cut', async () => {
    await saveDomingos();
    const [page = ''] = rawPages(
      await read(fixture.octoberId, 'format=pdf&split=none'),
    );

    expect(page).not.toContain('Domingos');
    expect(page).not.toContain('Outros');
  });

  it('starts every image that continues a part with its label', async () => {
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
      await read(fixture.decemberId, 'format=pdf&split=group'),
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
        'format=png&split=group',
        page,
      );
      expect(png.statusCode).toBe(200);
      const { width, height } = pngSize(png.rawPayload);
      expect(width).toBe(1080);
      expect(height).toBeLessThanOrEqual(1600);
    }
  });
});
