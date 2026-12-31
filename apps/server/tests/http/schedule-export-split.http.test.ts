import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { assignment, event } from '@church/db';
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
  services: unknown[];
}

interface DataService {
  startDay: string;
  endDay: string;
  title: string;
  oneOff: boolean;
  cancelled: boolean;
  startTime: string | null;
  endTime: string | null;
}

interface DataPartServices {
  services: DataService[];
}

/** A service as one line: its days, its times or "cancelled", its title. */
function serviceLine(service: DataService): string {
  const days =
    service.startDay === service.endDay
      ? service.startDay
      : `${service.startDay}–${service.endDay}`;
  const when = service.cancelled
    ? 'cancelled'
    : `${service.startTime}–${service.endTime}`;
  return `${days} ${when} ${service.title}${service.oneOff ? ', one-off' : ''}`;
}

/** Each part with its Events' start day and title, across its groups. */
async function parts(split: Split): Promise<PartSummary[]> {
  const response = await get('data', `split=${split}`);
  expect(response.statusCode).toBe(200);
  // A cut's `path` is checked on its own below; here, the part it ends in.
  return (response.json().parts as DataPart[]).map(
    ({ groups, services: _services, path: _path, ...part }) => ({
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
function pdfPages(response: LightMyRequestResponse): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'export-split-test-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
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

  it("lists each part's services in date and time order whatever their Event group", async () => {
    await saveDomingos();

    const response = await get('data', 'split=none');

    expect(response.statusCode).toBe(200);
    const [whole] = response.json().parts as DataPartServices[];
    expect(whole?.services.map(serviceLine)).toEqual([
      '2026-10-04 09:00–12:00 Culto da Família',
      '2026-10-07 19:30–21:00 Culto de Quarta',
      '2026-10-11 cancelled Culto da Família',
      '2026-10-14 cancelled Culto de Quarta',
      '2026-10-24–2026-10-25 08:00–12:00 Retiro, one-off',
    ]);
  });

  it('marks an Event one-off by its title across the whole export, not its part', async () => {
    const response = await get('data', 'split=week');

    expect(response.statusCode).toBe(200);
    expect(
      (response.json().parts as DataPartServices[]).map((part) =>
        part.services.map(serviceLine),
      ),
    ).toEqual([
      ['2026-10-04 09:00–12:00 Culto da Família'],
      [
        '2026-10-07 19:30–21:00 Culto de Quarta',
        '2026-10-11 cancelled Culto da Família',
      ],
      ['2026-10-14 cancelled Culto de Quarta'],
      ['2026-10-24–2026-10-25 08:00–12:00 Retiro, one-off'],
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

  it('keeps a published service happening in a Sector whose spot nobody fills', async () => {
    // Bruno Lima is Maternal's only Professor: without him, its spots are unfilled.
    await db
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.volunteerId, fixture.brunoId));

    const response = await get('data', 'split=sector');

    expect(response.statusCode).toBe(200);
    const [, maternal] = response.json().parts as DataPartServices[];
    expect(maternal?.services.map(serviceLine)).toEqual([
      '2026-10-04 09:00–10:30 Culto da Família',
      '2026-10-07 19:30–21:00 Culto de Quarta',
      '2026-10-11 cancelled Culto da Família',
    ]);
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
      await get('file', 'format=pdf&split=group,sector&per=export'),
    );

    // Each part starts a fresh image, its header naming it.
    expect(
      pages.map(
        (page) => /^Kids .*? – 31\/10\/2026 (.*? · \S+) /.exec(page)?.[1],
      ),
    ).toEqual([
      'Domingos · Berçário',
      'Domingos · Maternal',
      'Outros · Berçário',
      'Outros · Maternal',
    ]);
  });

  it('refuses the same cut twice', async () => {
    expect((await get('data', 'split=sector,sector')).statusCode).toBe(422);
  });

  it('takes at most two cuts, refusing a third in every read', async () => {
    expect((await get('data', 'split=week,sector')).statusCode).toBe(200);
    expect((await get('data', 'split=week,sector,role')).statusCode).toBe(422);
    expect(
      (await get('file', 'format=pdf&split=week,sector,role&per=export'))
        .statusCode,
    ).toBe(422);
    expect(
      (await get('preview', 'format=png&split=week,sector,role&per=export'))
        .statusCode,
    ).toBe(422);
  });
});

describe('Separar in the files', () => {
  it('starts each part on a fresh image, its header naming it, in one PDF', async () => {
    const response = await get('file', 'format=pdf&split=sector&per=export');

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026.pdf"`,
    );
    const [bercario = '', maternal = '', ...rest] = pdfPages(response);
    expect(rest).toEqual([]);
    // "n / total" counts the whole PDF.
    expect(bercario).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Berçário 1 ?\/ ?2 /,
    );
    expect(bercario).toContain('• Carla Dias');
    expect(bercario).not.toContain('Bruno Lima');
    expect(maternal).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Maternal 2 ?\/ ?2 /,
    );
    expect(maternal).toContain('• Bruno Lima');
    expect(maternal).not.toContain('Carla Dias');
  });

  it.each([
    'columns',
    'rows',
    'wall',
    'phone',
  ])('starts each part of a single export on a fresh page in the %s layout', async (layout) => {
    const response = await get(
      'file',
      `format=pdf&layout=${layout}&split=sector&per=export`,
    );

    expect(response.statusCode).toBe(200);
    const [bercario = '', maternal = '', ...rest] = pdfPages(response);
    expect(rest).toEqual([]);
    expect(bercario).toContain('Carla Dias');
    expect(bercario).not.toContain('Bruno Lima');
    expect(maternal).toContain('Bruno Lima');
    expect(maternal).not.toContain('Carla Dias');
  });

  it("makes a Sector part's Roles the columns of Datas em linhas", async () => {
    const response = await get(
      'file',
      'format=pdf&layout=rows&split=sector&per=export',
    );

    expect(response.statusCode).toBe(200);
    const [bercario = '', maternal = '', ...rest] = pdfPages(response);
    expect(rest).toEqual([]);
    // Each Role a column, ahead of the dates; the part already names the Sector.
    expect(bercario).toContain(
      'dom 4 out – dom 25 out Todos servem em Berçário Auxiliar Professor DOM 4 out',
    );
    expect(maternal).toMatch(/ Professor DOM 4 out /);
    expect(maternal).not.toContain('Auxiliar');
  });

  it('names the part atop every image it runs onto', async () => {
    await saveDomingos();
    const pages = pdfPages(
      await get('file', 'format=pdf&split=week,sector&per=export'),
    );

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Semana 01–04 out · Berçário /,
    );
    for (const page of pages) {
      expect(page).toMatch(
        /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Semana \d\d–\d\d out · \S+ /,
      );
    }
  });

  it.each([
    'columns',
    'rows',
    'wall',
    'phone',
  ])('names an Event in a week part of the %s layout only when the whole export uses its title once', async (layout) => {
    const pages = pdfPages(
      await get('file', `format=pdf&layout=${layout}&split=week&per=export`),
    );

    // Culto de Quarta is held once in its week but twice in the export.
    expect(pages).toHaveLength(4);
    expect(pages[1]).toMatch(/ Semana 05–11 out /);
    expect(pages[1]).not.toContain('Culto de Quarta');
    expect(pages[3]).toMatch(/ Semana 19–25 out /);
    expect(pages[3]).toContain('Retiro');
  });

  it('names an Event in a part only when its title is used once in the whole export', async () => {
    await saveDomingos();
    const [domingos = '', outros = ''] = pdfPages(
      await get('file', 'format=pdf&split=group&per=export'),
    );

    // Each group's Events all come from one template but the Retiro.
    expect(domingos).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Domingos /,
    );
    expect(domingos).not.toContain('Culto da Família');
    expect(outros).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Outros /,
    );
    expect(outros).not.toContain('Culto de Quarta');
    expect(outros).toContain('Retiro');
  });

  it('gives each Sector its own file with Por arquivo on the first level, its weeks run on inside', async () => {
    const pdf = (part: number) =>
      get(
        'file',
        `format=pdf&split=sector,week&per=part,together&part=${part}`,
      );
    const bercario = await pdf(1);
    const maternal = await pdf(2);

    expect(bercario.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Escala - Kids - Outubro 2026 - Berçário.pdf')}`,
    );
    const [first = ''] = pdfPages(bercario);
    // The header names the file's Sector; each week runs on under its name.
    expect(first).toMatch(/^Kids .*? – 31\/10\/2026 Berçário 1\/1 /);
    expect(first).not.toContain('Berçário · Semana');
    expect(first).toContain('Semana 01–04 out');
    expect(first).toContain('Semana 19–25 out');
    expect(pdfPages(maternal)[0]).toContain('Semana 01–04 out');
    expect((await pdf(3)).statusCode).toBe(404);
  });

  it('starts each Sector on a fresh image with Por imagem on the first level, its weeks run on inside', async () => {
    const pages = pdfPages(
      await get('file', 'format=pdf&split=sector,week&per=export,together'),
    );

    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatch(/^Kids .*? – 31\/10\/2026 Berçário /);
    expect(pages[1]).toMatch(/^Kids .*? – 31\/10\/2026 Maternal /);
    for (const page of pages) {
      expect(page).toContain('Semana 01–04 out');
      expect(page).not.toMatch(/(Berçário|Maternal) · Semana/);
    }
  });

  it.each([
    [
      'an inner level more separate than its outer one',
      'split=sector,week&per=together,part',
    ],
    [
      'a choice per level that is not one per level',
      'split=sector&per=part,together',
    ],
  ])('refuses %s', async (_, query) => {
    expect((await get('file', `format=pdf&${query}`)).statusCode).toBe(422);
    expect((await get('preview', `format=png&${query}`)).statusCode).toBe(422);
  });

  it('names each week part in the PDF, in order', async () => {
    const pages = pdfPages(
      await get('file', 'format=pdf&split=week&per=export'),
    );

    expect(
      pages.map(
        (page) => /^Kids .*? – 31\/10\/2026 (Semana \S+ \S+) /.exec(page)?.[1],
      ),
    ).toEqual([
      'Semana 01–04 out',
      'Semana 05–11 out',
      'Semana 12–18 out',
      'Semana 19–25 out',
    ]);
  });

  it("numbers a single export's images across its parts, named after the whole export", async () => {
    const first = await get(
      'file',
      'format=png&split=sector&per=export&page=1',
    );
    const second = await get(
      'file',
      'format=png&split=sector&per=export&page=2',
    );

    expect(first.statusCode).toBe(200);
    expect(first.headers['content-type']).toBe('image/png');
    expect(first.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - parte 1 de 2.png"`,
    );
    expect(second.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - parte 2 de 2.png"`,
    );
    expect(Buffer.compare(first.rawPayload, second.rawPayload)).not.toBe(0);
    expect(
      (await get('file', 'format=png&split=sector&per=export&page=3'))
        .statusCode,
    ).toBe(404);
    // The single export is its one part.
    expect(
      (await get('file', 'format=png&split=sector&per=export&part=2'))
        .statusCode,
    ).toBe(404);
    expect(
      (await get('file', 'format=png&split=sector&per=export&page=2')).headers[
        'content-disposition'
      ],
    ).toBe(second.headers['content-disposition']);
  });

  it('downloads one PNG per part with Uma por parte, named after it, and 404 past the last part', async () => {
    const png = (query: string) =>
      get('file', `format=png&split=sector&per=part&${query}`);
    const first = await png('part=1');
    const second = await png('part=2');
    const past = await png('part=3');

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
    // Each part fits one image.
    expect((await png('part=2&page=2')).statusCode).toBe(404);
  });

  it('makes one PDF of the chosen part with Uma por parte, named after it', async () => {
    const pdf = (part: number) =>
      get('file', `format=pdf&split=sector&per=part&part=${part}`);
    const maternal = await pdf(2);

    expect(maternal.statusCode).toBe(200);
    expect(maternal.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - Maternal.pdf"`,
    );
    const [page = '', ...rest] = pdfPages(maternal);
    expect(rest).toEqual([]);
    // Its one image, numbered on its own.
    expect(page).toMatch(
      /^Kids Outubro 2026 · 01\/10\/2026 – 31\/10\/2026 Maternal 1 ?\/ ?1 dom 4 out /,
    );
    expect(page).toContain('• Bruno Lima');
    expect(page).not.toContain('Carla Dias');
    expect((await pdf(3)).statusCode).toBe(404);
  });

  it('names a two-cut part after both cuts with Uma por parte', async () => {
    await saveDomingos();
    const response = await get(
      'file',
      'format=pdf&split=group,sector&per=part&part=3',
    );

    expect(response.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Escala - Kids - Outubro 2026 - Outros · Berçário.pdf')}`,
    );
  });

  it('names a week PNG after its week and the catch-all after its default name', async () => {
    const week = await get('file', 'format=png&split=week&per=part&part=2');
    expect(week.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Escala - Kids - Outubro 2026 - Semana 05–11 out.png')}`,
    );
    await saveDomingos();
    const catchAll = await get(
      'file',
      'format=png&split=group&per=part&part=2',
    );
    expect(catchAll.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026 - Outros.png"`,
    );
  });

  it('keeps an unsplit PNG unsuffixed', async () => {
    const response = await get(
      'file',
      'format=png&split=none&per=export&part=1',
    );

    expect(response.headers['content-disposition']).toContain(
      `filename="Escala - Kids - Outubro 2026.png"`,
    );
    expect((await get('file', 'format=png&part=2')).statusCode).toBe(404);
  });

  it("previews a single export's images across its parts, counting them all", async () => {
    const preview = (format: string, page: number) =>
      get('preview', `format=${format}&split=sector&per=export&page=${page}`);

    for (const format of ['pdf', 'png']) {
      const second = await preview(format, 2);
      expect(second.statusCode).toBe(200);
      expect(second.json().imageCount).toBe(2);
      expect(second.json().svg).not.toBe((await preview(format, 1)).json().svg);
      expect((await preview(format, 3)).statusCode).toBe(404);
    }
  });

  it('previews the chosen part with Uma por parte, counting only its images', async () => {
    const preview = (part: number, page = 1) =>
      get(
        'preview',
        `format=png&split=sector&per=part&part=${part}&page=${page}`,
      );

    const maternal = await preview(2);
    expect(maternal.statusCode).toBe(200);
    expect(maternal.json().imageCount).toBe(1);
    expect(maternal.json().svg).not.toBe((await preview(1)).json().svg);
    expect((await preview(2, 2)).statusCode).toBe(404);
    expect((await preview(3)).statusCode).toBe(404);
  });
});
