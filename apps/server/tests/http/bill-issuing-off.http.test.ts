import { appConfig } from '@church/app-config';
import { env } from '@church/env/server';
import {
  type CalendarDay,
  parseCalendarDay,
  resetClock,
  setTestClock,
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
import { buildServerConfig } from '@/main/di/server-config';
import { truncateAll } from '@/tests/integration/repositories/setup';
import {
  billedMonthsOf,
  billsOf,
  buildBillChurch,
  buildIssueBillsJob,
  buildPrices,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { moduleCalls, stateOf } from '@/tests/test-support/church-modules';
import { LAUNCH_PRICES, rangePricesOf } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const day = (value: string) => parseCalendarDay({ value });

const CHURCH = 'b3333333-3333-4333-8333-333333333333';
const SLUG = 'bills-off';
const ADMIN = `${SLUG}-admin`;
const OWNER = `${SLUG}-owner`;

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));

/** The Church, then its counts of 212 for February and March. */
const buildChurchOf212 = async (trialStartDay: CalendarDay) => {
  await buildBillChurch({ id: CHURCH, slug: SLUG, trialStartDay });
  for (const month of [day('2027-02-01'), day('2027-03-01')]) {
    await setHighestCount({ churchId: CHURCH, month, count: 212 });
  }
};

beforeAll(async () => {
  // BILLING_PROVIDER=off: no payment provider.
  server = await startUserHeaderApp({ paymentProvider: null });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
});

afterEach(() => {
  resetClock();
});

describe('BILLING_PROVIDER=off', () => {
  it('issues no Bill and settles no month, from the job or before a change', async () => {
    await buildChurchOf212(day('2026-01-01'));

    await tick('2027-04-01 00:00');
    at('2027-04-01 00:00');
    await buildIssueBillsJob({ issuesBills: false }).run();
    at('2027-04-05 12:00');
    expect(
      (await turn({ as: ADMIN, church: CHURCH, isOn: false })).statusCode,
    ).toBe(200);

    expect((await stateOf(CHURCH))?.offAppliesNotBefore).not.toBeNull();
    expect(await billsOf(CHURCH)).toEqual([]);
    expect(await billedMonthsOf(CHURCH)).toEqual([]);
  });

  it('previews what B2 previews: case 9’s April at R$ 99, not 198', async () => {
    // Trial 30/01 to 28/02, turned off inside it, on again at 09:00 on 1/03.
    await buildChurchOf212(day('2027-01-30'));
    at('2027-02-20 12:00');
    await turn({ as: ADMIN, church: CHURCH, isOn: false });
    await tick('2027-03-01 00:00');
    at('2027-03-01 09:00');
    await turn({ as: ADMIN, church: CHURCH, isOn: true });
    at('2027-03-15 12:00');

    const res = await server.call({
      as: OWNER,
      church: CHURCH,
      method: 'POST',
      path: '/church-settings/modules/next-bill',
      payload: { changes: [] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      issuedOn: '2027-04-01',
      dueOn: '2027-04-10',
      memberCount: 212,
      memberRange: { from: 151, upTo: 500 },
      lines: [
        {
          module: 'scheduling',
          kind: 'full',
          days: 30,
          unitPriceReais: 99,
          amountCentavos: 9900,
        },
      ],
      notes: [],
      runningTrials: [],
      turningOff: [],
      listPrices: [
        {
          module: 'scheduling',
          isOn: true,
          rangePrices: rangePricesOf(LAUNCH_PRICES),
        },
      ],
      totalCentavos: 9900,
    });
  });

  it('gives getBilling no Pix Automático state, even with its setting on', async () => {
    await buildChurchOf212(day('2026-01-01'));
    const withPixAutomatic = await startUserHeaderApp({
      paymentProvider: null,
      config: buildServerConfig({
        config: {
          ...appConfig,
          billing: { ...appConfig.billing, pixAutomaticEnabled: true },
        },
        undoWindowSeconds: env.UNDO_WINDOW_SECONDS,
      }),
    });
    try {
      at('2027-04-05 12:00');
      const res = await withPixAutomatic.call({
        as: OWNER,
        church: CHURCH,
        method: 'GET',
        path: '/billing',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        paymentMethod: 'pix-or-boleto-monthly',
        pixAutomatic: null,
      });
    } finally {
      await withPixAutomatic.app.close();
    }
  });
});
