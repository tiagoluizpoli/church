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

/** `none`, one cut, or comma-separated cuts in priority order. */
type Split = string;

function exportUrl(kind: 'data' | 'file' | 'preview', query: string) {
  return `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.octoberId}/${kind}?${query}`;
}

function get(kind: 'data' | 'file' | 'preview', query: string) {
  return app.inject({
    method: 'GET',
    url: exportUrl(kind, query),
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
}

interface PartSummary {
  kind: string;
  name: string | null;
  week: { from: string; to: string } | null;
  singleSector: string | null;
  singleRole: string | null;
  events: string[];
}

interface DataPart {
  kind: string;
  path: unknown[];
  name: string | null;
  week: { from: string; to: string } | null;
  singleSector: string | null;
  singleRole: string | null;
  groups: { events: { startDay: string; title: string }[] }[];
}

/** Each part with its Events' start day and title, across its groups. */
async function parts(split: Split): Promise<PartSummary[]> {
  const response = await get('data', `split=${split}`);
  expect(response.statusCode).toBe(200);
  // A cut's `path` is checked on its own below; here, the part it ends in.
  return (response.json().parts as DataPart[]).map(
    ({ groups, path: _path, ...part }) => ({
      ...part,
      events: groups.flatMap((group) =>
        group.events.map(
          (exported) => `${exported.startDay} ${exported.title}`,
        ),
      ),
    }),
  );
}

/** The PDF's text, page by page, whitespace collapsed. */
function pdfPages(pdf: Buffer): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-split-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  return execFileSync('pdftotext', ['-layout', path, '-'], {
    encoding: 'utf8',
  })
    .split('\f')
    .map((page) => page.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const WHOLE = {
  kind: 'all',
  name: null,
  week: null,
  singleSector: null,
  singleRole: null,
  events: [
    '2026-10-04 Culto da Família',
    '2026-10-07 Culto de Quarta',
    '2026-10-11 Culto da Família',
    '2026-10-14 Culto de Quarta',
    '2026-10-24 Retiro',
  ],
};

describe('Separar in the export data', () => {
  it('keeps one whole part with no split, and with split=none', async () => {
    const response = await get('data', '');
    expect(response.statusCode).toBe(200);
    expect(await parts('none')).toEqual([WHOLE]);
  });

  it('keeps one whole part by group when the Ministry has no Event groups', async () => {
    expect(await parts('group')).toEqual([WHOLE]);
  });

  it('splits by group in the saved order, the catch-all last', async () => {
    await saveDomingos();

    expect(await parts('group')).toEqual([
      {
        kind: 'group',
        name: 'Domingos',
        week: null,
        singleSector: null,
        singleRole: null,
        events: ['2026-10-04 Culto da Família', '2026-10-11 Culto da Família'],
      },
      {
        kind: 'catchAll',
        name: null,
        week: null,
        singleSector: null,
        singleRole: 'Professor',
        events: [
          '2026-10-07 Culto de Quarta',
          '2026-10-14 Culto de Quarta',
          '2026-10-24 Retiro',
        ],
      },
    ]);
  });

  it('splits by Monday-to-Sunday week in date order, each week kept inside the range', async () => {
    const week = (from: string, to: string, events: string[]) => ({
      kind: 'week',
      name: null,
      week: { from, to },
      singleSector: null,
      singleRole: null,
      events,
    });

    expect(await parts('week')).toEqual([
      week('2026-10-01', '2026-10-04', ['2026-10-04 Culto da Família']),
      {
        ...week('2026-10-05', '2026-10-11', [
          '2026-10-07 Culto de Quarta',
          '2026-10-11 Culto da Família',
        ]),
        singleSector: 'Maternal',
        singleRole: 'Professor',
      },
      week('2026-10-12', '2026-10-18', ['2026-10-14 Culto de Quarta']),
      {
        ...week('2026-10-19', '2026-10-25', ['2026-10-24 Retiro']),
        singleSector: 'Berçário',
        singleRole: 'Professor',
      },
    ]);
  });

  it('splits by Sector alphabetically, each part holding only its Sector', async () => {
    const response = await get('data', 'split=sector');
    const [bercario, maternal] = response.json().parts;

    expect(await parts('sector')).toEqual([
      {
        kind: 'sector',
        name: 'Berçário',
        week: null,
        singleSector: 'Berçário',
        singleRole: null,
        events: ['2026-10-04 Culto da Família', '2026-10-24 Retiro'],
      },
      {
        kind: 'sector',
        name: 'Maternal',
        week: null,
        singleSector: 'Maternal',
        singleRole: 'Professor',
        // The cancelled Sunday had a Maternal spot.
        events: [
          '2026-10-04 Culto da Família',
          '2026-10-07 Culto de Quarta',
          '2026-10-11 Culto da Família',
        ],
      },
    ]);
    expect(bercario.groups[0].events[0].timeBlocks[0].shifts).toEqual([
      {
        label: 'Turno 1',
        day: null,
        startTime: '09:00',
        endTime: '10:30',
        sectors: [
          {
            name: 'Berçário',
            paletteIndex: 1,
            people: [
              { name: 'Ana Souza', role: 'Auxiliar' },
              { name: 'Carla Dias', role: 'Professor' },
            ],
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
            name: 'Berçário',
            paletteIndex: 1,
            people: [{ name: 'Ána  Souza', role: 'Professor' }],
          },
        ],
      },
    ]);
    expect(maternal.groups[0].events[2]).toEqual({
      startDay: '2026-10-11',
      endDay: '2026-10-11',
      title: 'Culto da Família',
      cancelled: true,
      timeBlocks: [],
    });
  });

  it('splits by Role alphabetically, each part holding only its Role', async () => {
    const response = await get('data', 'split=role');
    const [auxiliar] = response.json().parts;

    expect(await parts('role')).toEqual([
      {
        kind: 'role',
        name: 'Auxiliar',
        week: null,
        singleSector: 'Berçário',
        singleRole: 'Auxiliar',
        events: ['2026-10-04 Culto da Família'],
      },
      {
        kind: 'role',
        name: 'Professor',
        week: null,
        singleSector: null,
        singleRole: 'Professor',
        events: [
          '2026-10-04 Culto da Família',
          '2026-10-07 Culto de Quarta',
          '2026-10-11 Culto da Família',
          '2026-10-24 Retiro',
        ],
      },
    ]);
    expect(auxiliar.groups[0].events[0].timeBlocks[0].shifts).toEqual([
      {
        label: 'Turno 1',
        day: null,
        startTime: '09:00',
        endTime: '10:30',
        sectors: [
          {
            name: 'Berçário',
            paletteIndex: 1,
            people: [{ name: 'Ana Souza', role: 'Auxiliar' }],
          },
        ],
      },
    ]);
  });

  it('refuses a split it does not know', async () => {
    expect((await get('data', 'split=month')).statusCode).toBe(422);
  });

  it('records the one cut that made each part, and none unsplit', async () => {
    const path = async (split: Split) =>
      ((await get('data', `split=${split}`)).json().parts as DataPart[]).map(
        (part) => part.path,
      );

    expect(await path('none')).toEqual([[]]);
    expect(await path('sector')).toEqual([
      [{ kind: 'sector', name: 'Berçário', week: null }],
      [{ kind: 'sector', name: 'Maternal', week: null }],
    ]);
  });

  it('cuts each part again by the next choice, in priority order', async () => {
    await saveDomingos();
    const step = (kind: string, name: string | null) => ({
      kind,
      name,
      week: null,
    });
    const response = await get('data', 'split=group,sector');

    expect(response.statusCode).toBe(200);
    expect(
      (response.json().parts as DataPart[]).map((part) => part.path),
    ).toEqual([
      [step('group', 'Domingos'), step('sector', 'Berçário')],
      [step('group', 'Domingos'), step('sector', 'Maternal')],
      [step('catchAll', null), step('sector', 'Berçário')],
      [step('catchAll', null), step('sector', 'Maternal')],
    ]);
    const part = (
      name: string,
      singleRole: string | null,
      events: string[],
    ) => ({
      kind: 'sector',
      name,
      week: null,
      singleSector: name,
      singleRole,
      events,
    });
    expect(await parts('group,sector')).toEqual([
      part('Berçário', null, ['2026-10-04 Culto da Família']),
      part('Maternal', 'Professor', [
        '2026-10-04 Culto da Família',
        '2026-10-11 Culto da Família',
      ]),
      part('Berçário', 'Professor', ['2026-10-24 Retiro']),
      part('Maternal', 'Professor', ['2026-10-07 Culto de Quarta']),
    ]);
  });

  it('names a part of several cuts after each, in order, in the PDF', async () => {
    await saveDomingos();
    const pages = pdfPages(
      (await get('file', 'format=pdf&split=group,sector')).rawPayload,
    );
    const text = pages.join(' ');
    const at = [
      'Domingos · Berçário',
      'Domingos · Maternal',
      'Outros · Berçário',
      'Outros · Maternal',
    ].map((name) => text.indexOf(name));

    // The parts run on: fewer pages than parts, one page header.
    expect(pages.length).toBeLessThan(4);
    expect(text.match(/Escala/g)).toHaveLength(1);
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((left, right) => left - right)).toEqual(at);
  });

  it('refuses the same cut twice', async () => {
    expect((await get('data', 'split=sector,sector')).statusCode).toBe(422);
  });
});

describe('Separar in the files', () => {
  it('runs each part on below the last, its bar naming it and its single line', async () => {
    const response = await get('file', 'format=pdf&split=sector');

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026.pdf"`,
    );
    const pages = pdfPages(response.rawPayload);
    // Both parts fit on one page: no paper wasted on a page per part.
    expect(pages).toHaveLength(1);
    const [page = ''] = pages;
    const at = page.indexOf('Maternal Todos servem como Professor em Maternal');
    expect(at).toBeGreaterThan(0);
    const bercario = page.slice(0, at);
    const maternal = page.slice(at);
    // The page header once, at the top; each part's bar names it.
    expect(bercario).toMatch(/^Escala /);
    expect(bercario).toContain('Berçário Todos servem em Berçário');
    expect(bercario).toContain('Professor Carla Dias');
    expect(bercario).not.toContain('Bruno Lima');
    expect(maternal).not.toContain('Escala');
    // The single Role is stated once, never over each list of names.
    expect(maternal).toContain('Bruno Lima');
    expect(maternal).not.toMatch(/Professor\s+Bruno Lima/);
    expect(maternal).not.toContain('Carla Dias');
    // The single Sector is dropped from the list table.
    expect(maternal).not.toContain('Setor');
  });

  it('names the part atop every page it runs onto', async () => {
    await saveDomingos();
    const pages = pdfPages(
      (await get('file', 'format=pdf&split=week,sector,role')).rawPayload,
    );

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]).toMatch(/^Escala .* Semana 01–04 out · /);
    for (const page of pages.slice(1)) {
      expect(page).toMatch(/^Semana \d\d–\d\d out · /);
    }
  });

  it('never prints the EventTemplate name every Event of a group shares', async () => {
    await saveDomingos();
    const [domingos = ''] = pdfPages(
      (await get('file', 'format=pdf&split=group')).rawPayload,
    );
    const at = domingos.indexOf('Outros');

    expect(domingos.slice(0, at)).toContain('Domingos');
    // The group's Events all come from "Culto da Família"; the catch-all's differ.
    expect(domingos.slice(0, at)).not.toContain('Culto da Família');
    expect(domingos.slice(at)).toContain('Culto de Quarta');
  });

  it('names each week part in the PDF', async () => {
    const pages = pdfPages(
      (await get('file', 'format=pdf&split=week')).rawPayload,
    );

    expect(pages).toHaveLength(1);
    const [page = ''] = pages;
    expect(page).toContain('Semana 01–04 out');
    expect(page.indexOf('Semana 01–04 out')).toBeLessThan(
      page.indexOf('Semana 19–25 out'),
    );
  });

  it('downloads one PNG per part, named after it, and 404 past the last part', async () => {
    const first = await get('file', 'format=png&split=sector&part=1');
    const second = await get('file', 'format=png&split=sector&part=2');
    const past = await get('file', 'format=png&split=sector&part=3');

    expect(first.statusCode).toBe(200);
    expect(first.headers['content-type']).toBe('image/png');
    expect(first.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Escala - Kids - Outubro 2026 - Berçário.png')}`,
    );
    expect(second.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - Maternal.png"`,
    );
    expect(Buffer.compare(first.rawPayload, second.rawPayload)).not.toBe(0);
    expect(past.statusCode).toBe(404);
    // A table image is one page of its part.
    const pastPage = await get('file', 'format=png&split=sector&part=2&page=2');
    expect(pastPage.statusCode).toBe(404);
  });

  it('names a week PNG after its week and the catch-all after its default name', async () => {
    const week = await get('file', 'format=png&split=week&part=2');
    expect(week.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Escala - Kids - Outubro 2026 - Semana 05–11 out.png')}`,
    );
    await saveDomingos();
    const catchAll = await get('file', 'format=png&split=group&part=2');
    expect(catchAll.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - Outros.png"`,
    );
  });

  it('keeps an unsplit PNG unsuffixed', async () => {
    const response = await get('file', 'format=png&split=none&part=1');

    expect(response.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026.png"`,
    );
    expect((await get('file', 'format=png&part=2')).statusCode).toBe(404);
  });

  it('previews each part: the PDF pages the parts share, each table image by part', async () => {
    const pdfPage = (page: number) =>
      get('preview', `format=pdf&split=sector&page=${page}`);
    const pngPart = (part: number) =>
      get('preview', `format=png&split=sector&part=${part}&page=1`);

    // Both parts share the PDF's one page.
    expect((await pdfPage(1)).statusCode).toBe(200);
    expect((await pdfPage(2)).statusCode).toBe(404);
    const maternal = await pngPart(2);
    expect(maternal.statusCode).toBe(200);
    expect(maternal.headers['content-type']).toBe('image/svg+xml');
    expect(maternal.body).not.toBe((await pngPart(1)).body);
    expect((await pngPart(3)).statusCode).toBe(404);
  });
});
