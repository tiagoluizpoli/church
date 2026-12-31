import {
  type Instant,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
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
import { payUnpaidBills } from '@/tests/test-support/bills';
import {
  buildModuleChurches,
  CHURCH,
  dataRetentionTo,
  moduleCalls,
  modulesOnWithoutTrial,
  NO_DATA_RETENTION,
  NOW,
  neverTurnedOn,
  SEEDED_TRIAL,
  trialsOf,
} from '@/tests/test-support/church-modules';
import { LAUNCH_PRICES, rangePricesOf } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { read, turn } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  await neverTurnedOn();
});

afterEach(async () => {
  resetClock();
  expect(await modulesOnWithoutTrial()).toEqual([]);
});

const at = (value: string): Instant => {
  const instant = parseInstant({ value });
  setTestClock({ instant });
  return instant;
};

/** Volunteer Scheduling as `getChurchModules` answers it, from a change or a read. */
const scheduling = async (answer: Promise<{ json(): unknown }>) => {
  const body = (await answer).json() as { modules: unknown[] };
  return body.modules[0];
};

/** Started at `NOW`: the same days as the seed builder's. */
const FIRST_TRIAL = {
  ...SEEDED_TRIAL,
  ...NO_DATA_RETENTION,
  trial: { ...SEEDED_TRIAL.trial, startedAt: NOW },
};

describe("a paid Module's Trial", () => {
  it('has none before the first turn-on', async () => {
    expect(await scheduling(read())).toEqual({
      module: 'scheduling',
      isOn: false,
      turningOff: null,
      locked: false,
      lockWaiting: false,
      listPriceReais: 50,
      rangePrices: rangePricesOf(LAUNCH_PRICES),
      trial: null,
      chargeableFrom: null,
      dataRetention: null,
      free: null,
    });
  });

  it('starts at the first turn-on: the start day and 29 more, costing money from day 31', async () => {
    const res = await turn({ as: 'olga', isOn: true });

    expect(res.statusCode).toBe(200);
    expect(await scheduling(Promise.resolve(res))).toEqual({
      module: 'scheduling',
      isOn: true,
      turningOff: null,
      locked: false,
      lockWaiting: false,
      listPriceReais: 50,
      rangePrices: rangePricesOf(LAUNCH_PRICES),
      ...FIRST_TRIAL,
      free: null,
    });
    expect(await scheduling(read({ as: 'ada' }))).toMatchObject(FIRST_TRIAL);
    expect(await trialsOf()).toEqual([
      {
        churchId: CHURCH,
        module: 'scheduling',
        startedAt: toDate({ instant: NOW }),
        lastDay: new Date('2026-11-30T00:00:00Z'),
        chargeableFrom: new Date('2026-12-01T00:00:00Z'),
        noticeDaysSent: [],
      },
    ]);
  });

  it("counts the Church's days across a month end: 23:30 on 20/12 in São Paulo is 21/12 in UTC", async () => {
    const startedAt = at('2026-12-21T02:30:00.000Z');

    await turn({ isOn: true });

    expect(await scheduling(read())).toMatchObject({
      trial: { startedAt, lastDay: '2027-01-18' },
      chargeableFrom: '2027-01-19',
    });
  });

  it('keeps its dates when turned off and on again inside it, and stays free to its last day', async () => {
    await turn({ isOn: true });
    at('2026-11-10T12:00:00.000Z');
    await turn({ isOn: false });

    expect(await scheduling(read())).toMatchObject({
      isOn: false,
      ...FIRST_TRIAL,
      ...dataRetentionTo('2027-11-10'),
    });

    // 23:30 on 30/11 in São Paulo, its last day; already 01/12 in UTC.
    at('2026-12-01T02:30:00.000Z');
    await turn({ isOn: true });

    expect(await scheduling(read())).toMatchObject({
      isOn: true,
      ...FIRST_TRIAL,
    });
  });

  it('never restarts: on again after its last day costs money from that day', async () => {
    await turn({ isOn: true });
    at('2026-11-10T12:00:00.000Z');
    await turn({ isOn: false });

    // 23:30 on 01/12 in São Paulo, its first day past the Trial.
    at('2026-12-02T02:30:00.000Z');
    await turn({ isOn: true });

    expect(await scheduling(read())).toMatchObject({
      isOn: true,
      trial: FIRST_TRIAL.trial,
      chargeableFrom: '2026-12-01',
    });

    at('2027-01-05T12:00:00.000Z');
    await turn({ isOn: false });
    const paidOn = parseCalendarDay({ value: '2027-01-05' });
    await payUnpaidBills({ churchId: CHURCH, paidOn });
    // Past the Trial it waits for the month's end: the job applies it (#1762).
    at('2027-02-01T03:00:00.000Z');
    await server.root.timedWork.runner.runDue({ logError: () => {} });
    expect(await scheduling(read())).toMatchObject({ isOn: false });
    at('2027-02-03T12:00:00.000Z');
    await turn({ isOn: true });

    expect(await scheduling(read())).toMatchObject({
      isOn: true,
      trial: FIRST_TRIAL.trial,
      chargeableFrom: '2027-02-03',
    });
    expect(await trialsOf()).toHaveLength(1);
  });
});
