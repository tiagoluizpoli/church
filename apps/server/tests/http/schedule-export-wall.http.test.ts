import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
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
import { buildEventTemplate } from '@/seeds/builders/planning';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { pdfPayload } from '@/tests/test-support/export-render';
import { buildScheduleExportApp } from '@/tests/test-support/schedule-export-app';
import {
  EXPORT_CHURCH_A,
  type ScheduleExportFixture,
  seedCardServices,
  seedScheduleExport,
  seedTallBands,
} from '@/tests/test-support/schedule-export-fixture';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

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

interface WallRequest {
  cycleId?: string;
  format: 'pdf' | 'png';
  page?: number;
}

function readWall({ cycleId, format, page = 1 }: WallRequest) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${cycleId ?? fixture.octoberId}/file?format=${format}&layout=wall&page=${page}`,
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
}

/** Every wall image, read until the 404 past the last. */
async function readAllImages(cycleId?: string) {
  const images = [];
  for (let page = 1; ; page += 1) {
    const response = await readWall({ cycleId, format: 'png', page });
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

/** A PNG's size in pixels, from its IHDR chunk. */
function pngSize(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

function poppler(
  tool: 'pdftotext' | 'pdfinfo',
  response: LightMyRequestResponse,
) {
  const dir = mkdtempSync(join(tmpdir(), 'export-wall-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdfPayload(response));
  const args = tool === 'pdftotext' ? ['-raw', path, '-'] : [path];
  return execFileSync(tool, args, { encoding: 'utf8' });
}

/** Each PDF page's text in content order, one entry per image. */
async function wallPages(cycleId?: string) {
  const response = await readWall({ cycleId, format: 'pdf' });
  expect(response.statusCode).toBe(200);
  return poppler('pdftotext', response)
    .split('\f')
    .slice(0, -1)
    .map((page) => page.replace(/\s+/g, ' ').trim());
}

describe('Mural de cartões (layout=wall)', () => {
  it('renders 1600×1131 images and an A4 landscape PDF with a page per image', async () => {
    const images = await readAllImages();
    const pdf = await readWall({ format: 'pdf' });

    expect(images).toEqual([
      {
        name: 'Escala - Kids - Outubro 2026.png',
        size: { width: 1600, height: 1131 },
      },
    ]);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const info = poppler('pdfinfo', pdf);
    expect(info).toMatch(/Pages:\s+1\n/);
    expect(info).toMatch(/Page size:\s+841\.89 x 595\.276 pts \(A4\)/);
    const preview = await app.inject({
      method: 'GET',
      url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.octoberId}/preview?format=png&layout=wall&page=1`,
    });
    expect(preview.json().svg).toMatch(
      /^<svg viewBox="0 0 841\.88976378 595\.275590551"/,
    );
  });

  it('lays one card per service in date order, a cancelled one saying so, with the names intact', async () => {
    const [page] = await wallPages();

    expect(page).toBe(
      [
        'Kids Outubro 2026 · 01/10/2026 – 31/10/2026 dom 4 out – dom 25 out 1 / 1',
        'DOM 4 out 09h00–12h00',
        '09h00–10h30 Berçário Auxiliar • Ana Souza Professor • Carla Dias',
        'Maternal Professor • Bruno Lima',
        '10h30–12h00 Berçário Professor • Ána Souza',
        'QUA 7 out 19h30–21h00 Maternal Professor • Bruno Lima',
        'DOM 11 out Cancelado',
        'QUA 14 out Cancelado',
        'SÁB 24 out – DOM 25 out 08h00–12h00 Retiro',
        'sáb 24 out · 08h00–12h00 Berçário Professor • Carla Dias',
        'dom 25 out · 08h00–12h00 Berçário Professor • Carla Dias',
      ].join(' '),
    );
  });

  it('starts the next image with a whole card when it does not fit the space left', async () => {
    const cycleId = fixture.decemberId;
    const days = Array.from(
      { length: 11 },
      (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`,
    );
    await seedCardServices({ fixture, cycleId, days, shifts: 6 });

    const images = await readAllImages(cycleId);
    const pages = await wallPages(cycleId);

    expect(images.map(({ name }) => name)).toEqual(
      [1, 2, 3].map(
        (part) => `Escala - Kids - Dezembro 2026 - parte ${part} de 3.png`,
      ),
    );
    for (const { size } of images) {
      expect(size).toEqual({ width: 1600, height: 1131 });
    }
    // Five cards a row, one row an image; no card is cut.
    expect(pages.map((page) => page.match(/ 08h00–13h59 /g)?.length)).toEqual([
      5, 5, 1,
    ]);
    expect(pages.map((page) => page.split(' • Carla Dias').length - 1)).toEqual(
      [30, 30, 6],
    );
    expect(pages.join(' ')).not.toContain('contin');
    expect(pages.map((page) => /^Kids .* (\d \/ 3) /.exec(page)?.[1])).toEqual([
      '1 / 3',
      '2 / 3',
      '3 / 3',
    ]);
  });

  it('cuts a card taller than an image by Shift, going on in the next column', async () => {
    const cycleId = fixture.decemberId;
    for (const [day, shifts] of [
      ['2026-12-06', 3],
      ['2026-12-13', 16],
      ['2026-12-20', 3],
    ] as const) {
      await seedCardServices({ fixture, cycleId, days: [day], shifts });
    }

    const pages = await wallPages(cycleId);

    expect(pages).toHaveLength(1);
    const [page = ''] = pages;
    const tall = page.slice(
      page.indexOf('DOM 13 dez'),
      page.indexOf('DOM 20 dez'),
    );
    // Nine whole Shifts fit the first piece; the later piece repeats the heading.
    expect(tall).toBe(
      [
        'DOM 13 dez 08h00–23h59',
        ...[8, 9, 10, 11, 12, 13, 14, 15, 16].map(shiftText),
        'continua na próxima coluna →',
        'DOM 13 dez 08h00–23h59 continuação',
        ...[17, 18, 19, 20, 21, 22, 23].map(shiftText),
        '',
      ].join(' '),
    );
  });

  it('cuts a Shift taller than an image by groups of Sectors, going on in the next image', async () => {
    const template = await buildEventTemplate({
      db: schedulingTestDb,
      churchId: EXPORT_CHURCH_A,
      name: 'Culto da Família',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [],
    });
    const { cycleId } = await seedTallBands({
      ministryId: fixture.kidsId,
      sundayTemplateId: template.template.id,
      withCancellations: true,
    });

    const images = await readAllImages(cycleId);
    const pages = await wallPages(cycleId);

    expect(images.map(({ name }) => name)).toEqual([
      'Escala - Kids - Fevereiro 2027 - parte 1 de 2.png',
      'Escala - Kids - Fevereiro 2027 - parte 2 de 2.png',
    ]);
    // Six Sectors of eight people: the first four fit an image, under the heading.
    const sectors = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, index) =>
        sectorText(from + index, 8),
      );
    expect(pages[0]).toBe(
      [
        'Kids Fevereiro 2027 · 01/02/2027 – 28/02/2027 dom 7 fev – sáb 13 fev Todos servem como Monitor 1 / 2',
        'DOM 7 fev 09h00–12h00',
        ...[1, 2, 3, 4].map((sala) => sectorText(sala, 5)),
        'DOM 7 fev 14h00–17h00',
        ...[1, 2, 3, 4].map((sala) => sectorText(sala, 7)),
        'DOM 7 fev 18h00–21h00',
        ...sectors(1, 4),
        'continua na próxima coluna →',
        'DOM 7 fev 18h00–21h00 continuação',
        ...sectors(5, 6),
        'SÁB 13 fev 08h00–12h00 Retiro',
        ...sectors(1, 4),
        'continua na próxima imagem →',
      ].join(' '),
    );
    expect(pages[1]).toBe(
      [
        'Kids Fevereiro 2027 · 01/02/2027 – 28/02/2027 sáb 13 fev – dom 21 fev Todos servem como Monitor 2 / 2',
        'SÁB 13 fev 08h00–12h00 Retiro continuação',
        ...sectors(5, 6),
        'DOM 14 fev Cancelado',
        'DOM 21 fev 09h00–12h00',
        ...[1, 2, 3, 4].map((sala) => sectorText(sala, 5)),
        'DOM 21 fev 14h00–17h00',
        ...[1, 2, 3, 4].map((sala) => sectorText(sala, 7)),
        'DOM 21 fev Cancelado',
      ].join(' '),
    );
  });
});

/** One seeded card Shift from `hour`: Carla Dias as Professor in Berçário. */
function shiftText(hour: number) {
  const at = String(hour).padStart(2, '0');
  return `${at}h00–${at}h59 Berçário Professor • Carla Dias`;
}

/**
 * A tall-band Sector: "Sala n" with `people` Monitors, taking the next people
 * of the pool.
 */
function sectorText(sala: number, people: number) {
  const names = Array.from(
    { length: people },
    (_, index) =>
      `• Voluntário ${String((sala - 1) * people + index + 1).padStart(2, '0')} Conceição`,
  );
  return [`Sala ${sala} Monitor`, ...names].join(' ');
}
