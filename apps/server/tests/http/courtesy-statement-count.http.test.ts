import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { truncateAll } from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  CHURCH,
} from '@/tests/test-support/church-modules';
import { countStatementsOf } from '@/tests/test-support/statement-count';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;

/** 12:00 on 10/12 in São Paulo: the seeded Trial ended on 30/11, so the Church pays. */
const PAYING = parseInstant({ value: '2026-12-10T15:00:00.000Z' });

/**
 * The statements of each read the Courtesy reaches, for a Church with none,
 * measured on spec/1554-operator-tools (75273abc2) before #1814: the Courtesy
 * rides inside a statement each read already makes (spec #1554, table D).
 */
const BASE_STATEMENTS = {
  // 6 then; spec #1553 (#1957) added two: whether Service Invoices are on, and
  // whether the Church has one; #2068 one: the unpaid Bills it counts.
  getBilling: 9,
  // 10 then; #2058 added one: the prices Faturamento shows.
  previewNextBill: 11,
  // 17 then; spec #1555 (#1818) added one: the retention period's read.
  getChurchModules: 18,
  getCallerCapabilities: 2,
  getBillingProfile: 5,
};

const READS = {
  getBilling: { method: 'GET', path: '/billing' },
  previewNextBill: {
    method: 'POST',
    path: '/church-settings/modules/next-bill',
    payload: { changes: [] },
  },
  getChurchModules: { method: 'GET', path: '/church-settings/modules' },
  getCallerCapabilities: { method: 'GET', path: '/caller-capabilities' },
  getBillingProfile: { method: 'GET', path: '/billing/profile' },
} as const;

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: PAYING });
  await truncateAll();
  await buildModuleChurches();
});

afterEach(() => {
  resetClock();
});

describe('the reads a Courtesy reaches, for a Church with none', () => {
  it('make as many statements as before B6', async () => {
    const counts: Record<string, number> = {};
    for (const [name, read] of Object.entries(READS)) {
      // Warm once: the first request of a run reads what later ones cache.
      await server.call({ as: 'olga', church: CHURCH, ...read });
      const { result, statements } = await countStatementsOf({
        work: () => server.call({ as: 'olga', church: CHURCH, ...read }),
      });
      expect(result.statusCode, name).toBe(200);
      counts[name] = statements;
    }

    expect(counts).toEqual(BASE_STATEMENTS);
  });
});
