import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appConfig } from '@church/app-config';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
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
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { resetSchedulingPhase3Db } from '@/tests/scheduling-reshape/setup';
import { pdfPayload } from '@/tests/test-support/export-render';
import { buildScheduleExportApp } from '@/tests/test-support/schedule-export-app';
import {
  EXPORT_CHURCH_A,
  type HugeSectorRole,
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

type Layout = 'columns' | 'rows' | 'wall' | 'phone';

/** Apoio 031–060, Intercessão 061–150 and Recepção 001–030, in that order. */
const ROLES: HugeSectorRole[] = [
  { name: 'Recepção', people: 30 },
  { name: 'Apoio', people: 30 },
  { name: 'Intercessão', people: 90 },
];
const PEOPLE = 150;
const LANDSCAPE_HEIGHT_PT = 595.28;
const LANDSCAPE_BOTTOM_MARGIN_PT = 18;
const PHONE_MAX_HEIGHT_PX = 1600;

function read(layout: Layout, format: 'pdf' | 'png', page = 1) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/export/ministries/${fixture.kidsId}/cycles/${fixture.decemberId}/file?format=${format}&layout=${layout}&page=${page}`,
    cookies: { [appConfig.localeCookieName]: 'pt-BR' },
  });
}

/** A PNG's size in pixels, from its IHDR chunk. */
function pngSize(png: Buffer) {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Every image's size, read until the 404 past the last. */
async function imageSizes(layout: Layout) {
  const sizes = [];
  for (let page = 1; ; page += 1) {
    const response = await read(layout, 'png', page);
    if (response.statusCode === 404) return sizes;
    expect(response.statusCode).toBe(200);
    sizes.push(pngSize(response.rawPayload));
  }
}

function pdfFile(pdf: Buffer) {
  const dir = mkdtempSync(join(tmpdir(), 'export-tall-sector-'));
  const path = join(dir, 'out.pdf');
  writeFileSync(path, pdf);
  return path;
}

/** Each PDF page's text in content order, whitespace collapsed. */
async function pdfPages(layout: Layout) {
  const response = await read(layout, 'pdf');
  expect(response.statusCode).toBe(200);
  const path = pdfFile(pdfPayload(response));
  const text = execFileSync('pdftotext', ['-raw', path, '-'], {
    encoding: 'utf8',
  });
  const words = execFileSync('pdftotext', ['-bbox', path, '-'], {
    encoding: 'utf8',
  });
  return {
    pages: text
      .split('\f')
      .slice(0, -1)
      .map((page) => page.replace(/\s+/g, ' ').trim()),
    /** The bottom of the lowest word on each page, in points. */
    lowest: words
      .split('<page ')
      .slice(1)
      .map((page) =>
        Math.max(
          ...[...page.matchAll(/yMax="([\d.]+)"/g)].map(([, y]) => Number(y)),
        ),
      ),
  };
}

/** "Membro 001 Prado" on: the seeded people, numbered from 1. */
function member(number: number) {
  return `Membro ${String(number).padStart(3, '0')} Prado`;
}

/** A page with each run of seeded names written as its first and last number. */
function compact(page: string) {
  return page
    .replace(/(• Membro \d+ Prado ?)+/g, (run) => {
      const numbers = run.match(/\d+/g) ?? [];
      return `[${numbers[0]}–${numbers.at(-1)}] `;
    })
    .trim();
}

const HEADER = 'Kids Dezembro 2026 · 01/12/2026 – 31/12/2026 dom 6 dez';
/** The header's line for a part where everyone serves in Salão. */
const IN_SALAO = 'Todos servem em Salão';
const AS_APOIO = 'Todos servem como Apoio em Salão';

/** How many times each of the first `count` people is named in the pages. */
function namings(pages: string[], count: number) {
  const all = pages.join(' ');
  return Array.from(
    { length: count },
    (_, index) => all.split(`• ${member(index + 1)}`).length - 1,
  );
}

describe('a Sector taller than a whole image', () => {
  it('cuts a phone card by Roles, then by names, never past 1600 px', async () => {
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06'],
      shifts: 1,
      roles: ROLES,
    });

    const sizes = await imageSizes('phone');
    const { pages } = await pdfPages('phone');

    expect(sizes).toHaveLength(3);
    for (const { width, height } of sizes) {
      expect(width).toBe(1080);
      expect(height).toBeLessThanOrEqual(PHONE_MAX_HEIGHT_PX);
    }
    expect(namings(pages, PEOPLE)).toEqual(Array(PEOPLE).fill(1));
    // Apoio fills an image; Intercessão, too tall alone, is cut between
    // names, and Recepção joins its last piece.
    expect(pages.map(compact)).toEqual([
      `${HEADER} ${IN_SALAO} 1 / 3 DOM 6 dez 08h00–08h59 Culto Apoio [031–060] continua na próxima imagem →`,
      `${HEADER} ${IN_SALAO} 2 / 3 DOM 6 dez 08h00–08h59 continuação Culto Intercessão [061–130] continua na próxima imagem →`,
      `${HEADER} ${IN_SALAO} 3 / 3 DOM 6 dez 08h00–08h59 continuação Culto Intercessão [131–150] Recepção [001–030]`,
    ]);
  });

  it('cuts a Mural card by Roles, then by names, every piece inside the image', async () => {
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06'],
      shifts: 1,
      roles: ROLES,
    });

    const { pages, lowest } = await pdfPages('wall');

    expect(namings(pages, PEOPLE)).toEqual(Array(PEOPLE).fill(1));
    for (const bottom of lowest) {
      expect(bottom).toBeLessThanOrEqual(
        LANDSCAPE_HEIGHT_PT - LANDSCAPE_BOTTOM_MARGIN_PT,
      );
    }
    // Pieces flow into the next column like cards, each repeating the Sector.
    expect(pages.map(compact)).toEqual([
      [
        `${HEADER} ${IN_SALAO} 1 / 1`,
        'DOM 6 dez 08h00–08h59 Culto Salão Apoio [031–060] continua na próxima coluna →',
        'DOM 6 dez 08h00–08h59 Culto continuação Salão Intercessão [061–105] continua na próxima coluna →',
        'DOM 6 dez 08h00–08h59 Culto continuação Salão Intercessão [106–150] continua na próxima coluna →',
        'DOM 6 dez 08h00–08h59 Culto continuação Salão Recepção [001–030]',
      ].join(' '),
    ]);
  });

  it('breaks a Datas em colunas Role row between names, the dates repeated', async () => {
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06'],
      shifts: 1,
      roles: ROLES,
    });

    const { pages, lowest } = await pdfPages('columns');

    expect(namings(pages, PEOPLE)).toEqual(Array(PEOPLE).fill(1));
    for (const bottom of lowest) {
      expect(bottom).toBeLessThanOrEqual(
        LANDSCAPE_HEIGHT_PT - LANDSCAPE_BOTTOM_MARGIN_PT,
      );
    }
    // Every image repeats the dates; a later piece of the row says so.
    expect(pages.map(compact)).toEqual([
      `${HEADER} ${IN_SALAO} 1 / 4 DOM 6 dez 08h00–08h59 Culto Salão Apoio [031–060]`,
      `${HEADER} ${IN_SALAO} 2 / 4 DOM 6 dez 08h00–08h59 Culto Salão Intercessão [061–108]`,
      `${HEADER} ${IN_SALAO} 3 / 4 DOM 6 dez 08h00–08h59 Culto Salão Intercessão continuação [109–150]`,
      `${HEADER} ${IN_SALAO} 4 / 4 DOM 6 dez 08h00–08h59 Culto Salão Recepção [001–030]`,
    ]);
  });

  it('breaks a Datas em linhas Shift row taller than an image between names', async () => {
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06'],
      shifts: 1,
      roles: ROLES,
    });

    const { pages, lowest } = await pdfPages('rows');

    expect(pages).toHaveLength(2);
    expect(namings(pages, PEOPLE)).toEqual(Array(PEOPLE).fill(1));
    for (const bottom of lowest) {
      expect(bottom).toBeLessThanOrEqual(
        LANDSCAPE_HEIGHT_PT - LANDSCAPE_BOTTOM_MARGIN_PT,
      );
    }
  });

  it('breaks a Datas em linhas service between its Shift rows when it fills more than an image', async () => {
    await seedHugeSector({
      fixture,
      cycleId: fixture.decemberId,
      days: ['2026-12-06'],
      shifts: 3,
      roles: [{ name: 'Apoio', people: 25 }],
    });

    const { pages, lowest } = await pdfPages('rows');

    // A Shift row an image, each naming the service again, under its Role
    // (the one Sector is the export's own, so no band names it again).
    expect(pages.map(compact)).toEqual([
      `${HEADER} ${AS_APOIO} 1 / 3 Apoio DOM 6 dez 08h00–10h59 Culto 08h00–08h59 [001–025]`,
      `${HEADER} ${AS_APOIO} 2 / 3 Apoio DOM 6 dez 08h00–10h59 Culto continuação 09h00–09h59 [001–025]`,
      `${HEADER} ${AS_APOIO} 3 / 3 Apoio DOM 6 dez 08h00–10h59 Culto continuação 10h00–10h59 [001–025]`,
    ]);
    expect(namings(pages, 25)).toEqual(Array(25).fill(3));
    for (const bottom of lowest) {
      expect(bottom).toBeLessThanOrEqual(
        LANDSCAPE_HEIGHT_PT - LANDSCAPE_BOTTOM_MARGIN_PT,
      );
    }
  });
});
