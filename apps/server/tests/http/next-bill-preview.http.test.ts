import { churchModule } from '@church/db';
import {
  addMilliseconds,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  billFor,
  buildBillChurch,
  buildIssueBillsJob,
  payUnpaidBills,
  runTimedWorkAt,
  saoPaulo,
} from '@/tests/test-support/bills';
import {
  buildBlock,
  buildModuleChurches,
  buildPerson,
  CHURCH,
  DAY_MS,
  HOUR_MS,
  moduleCalls,
  NOW,
  neverTurnedOn,
} from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { LAUNCH_PRICES, rangePricesOf } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { change, turn } = moduleCalls(() => server);

const preview = ({
  as = 'olga',
  changes = [],
}: {
  as?: string;
  changes?: unknown[];
} = {}) =>
  server.call({
    as,
    church: CHURCH,
    method: 'POST',
    path: '/church-settings/modules/next-bill',
    payload: { changes },
  });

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
  await buildPerson({ key: 'fin', roles: ['finance'] });
});

afterEach(() => {
  resetClock();
});

/** Olga, Ada, Abe, Pat and Fin: five `member` rows, the first Range. */
const FIRST_RANGE = { memberCount: 5, memberRange: { from: 0, upTo: 150 } };

/** The seeded Trial ends on 30/11: December is the first month charged. */
const DECEMBER_BILL = {
  issuedOn: '2026-12-01',
  dueOn: '2026-12-10',
  ...FIRST_RANGE,
  lines: [
    {
      module: 'scheduling',
      kind: 'full',
      days: 31,
      unitPriceReais: 50,
      amountCentavos: 5000,
    },
  ],
  notes: [],
  runningTrials: [{ module: 'scheduling', lastDay: '2026-11-30' }],
  turningOff: [],
  listPrices: [
    {
      module: 'scheduling',
      isOn: true,
      rangePrices: rangePricesOf(LAUNCH_PRICES),
    },
  ],
  totalCentavos: 5000,
};

describe('previewing the next Bill', () => {
  it.each([
    ['the Owner', 'olga'],
    ['a Finance holder', 'fin'],
  ])('answers %s with the Bill issued on the 1st', async (_who, as) => {
    const res = await preview({ as });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(DECEMBER_BILL);
  });

  it('refuses an Admin without Finance', async () => {
    const res = await preview({ as: 'ada' });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
  });

  it('refuses a Module the Church can’t turn on or off', async () => {
    const res = await preview({ changes: [{ module: 'core', isOn: false }] });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'MODULE_NOT_SWITCHABLE' });
  });

  it('turning off once it costs money keeps only the month already started', async () => {
    // 12:00 on 10/12 in São Paulo: the turn-off waits for the month's end.
    setTestClock({
      instant: parseInstant({ value: '2026-12-10T15:00:00.000Z' }),
    });
    const changes = [{ module: 'scheduling', isOn: false }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      issuedOn: '2027-01-01',
      dueOn: '2027-01-10',
      lines: [],
      runningTrials: [],
      turningOff: [{ module: 'scheduling', day: '2027-01-01' }],
      totalCentavos: 0,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('turning on for the first time gives a note naming the Bill where charging starts', async () => {
    await neverTurnedOn();
    // 12:00 on 15/11 in São Paulo: free to 14/12, costing money from 15/12.
    setTestClock({
      instant: parseInstant({ value: '2026-11-15T15:00:00.000Z' }),
    });
    const changes = [{ module: 'scheduling', isOn: true }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      lines: [],
      notes: [
        {
          module: 'scheduling',
          chargeableFrom: '2026-12-15',
          firstBillOn: '2027-01-01',
        },
      ],
      runningTrials: [{ module: 'scheduling', lastDay: '2026-12-14' }],
      totalCentavos: 0,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('turning on again after the Trial charges this month’s rest and the next', async () => {
    await change({
      as: 'olga',
      changes: [{ module: 'scheduling', isOn: false }],
    });
    // 07:00 on 28/12 in São Paulo, after the Trial.
    setTestClock({
      instant: addMilliseconds({ instant: NOW, milliseconds: 57 * DAY_MS }),
    });
    const changes = [{ module: 'scheduling', isOn: true }];

    const previewed = await preview({ changes });
    expect(previewed.json()).toEqual({
      ...DECEMBER_BILL,
      issuedOn: '2027-01-01',
      dueOn: '2027-01-10',
      lines: [
        {
          module: 'scheduling',
          kind: 'pro-rated',
          days: 4,
          unitPriceReais: 50,
          amountCentavos: 645,
        },
        { ...DECEMBER_BILL.lines[0], days: 31 },
      ],
      runningTrials: [],
      totalCentavos: 5645,
    });
    expect((await change({ as: 'olga', changes })).statusCode).toBe(200);
    expect((await preview()).json()).toEqual(previewed.json());
  });

  it('names no running Trial for a Module turned off inside it', async () => {
    const changes = [{ module: 'scheduling', isOn: false }];

    expect((await preview({ changes })).json().runningTrials).toEqual([]);
  });

  it('changes nothing', async () => {
    await preview({ changes: [{ module: 'scheduling', isOn: false }] });

    expect((await preview()).json()).toEqual(DECEMBER_BILL);
  });
});

describe('why the next Bill never comes (#2058)', () => {
  const BILLS_CHURCH = 'b2058000-0000-4000-8000-000000000001';
  const SLUG = 'bills-why';
  const day = (value: string) => parseCalendarDay({ value });
  /** Long past its Trial, and one inside it until after 01/12. */
  const PAYING = day('2026-01-01');
  const IN_TRIAL = day('2026-11-10');
  const LOCKED_AT = toDate({ instant: saoPaulo('2026-11-19 09:00') });
  const at = (wallClock: string) =>
    setTestClock({ instant: saoPaulo(wallClock) });
  const build = (trialStartDay = PAYING, timezone?: string) =>
    buildBillChurch({ id: BILLS_CHURCH, slug: SLUG, trialStartDay, timezone });
  const turnOff = async () => {
    const res = await turn({
      as: `${SLUG}-owner`,
      church: BILLS_CHURCH,
      isOn: false,
    });
    expect(res.statusCode).toBe(200);
  };
  /** Scheduling's Lock columns: applied, waiting for a running block, or none. */
  const setLock = (lock: Partial<typeof churchModule.$inferInsert>) =>
    db
      .update(churchModule)
      .set({ lockedSince: null, ...lock })
      .where(eq(churchModule.churchId, BILLS_CHURCH));
  const late = (month: string) =>
    insertDueBill({
      churchId: BILLS_CHURCH,
      month: `${month}-01`,
      dueOn: `${month}-10`,
    });
  const told = async () => {
    const res = await server.call({
      as: `${SLUG}-owner`,
      church: BILLS_CHURCH,
      method: 'POST',
      path: '/church-settings/modules/next-bill',
      payload: { changes: [] },
    });
    expect(res.statusCode).toBe(200);
    const { noBillReason, turningOff, overdueBills } = res.json();
    return { noBillReason, turningOff, overdueBills };
  };
  /** December's Bill as the 1st leaves it: its status, or undefined with none. */
  const issuedOnThe1st = async () => {
    at('2026-12-01 00:00');
    await buildIssueBillsJob({
      moduleLockCommands: { turnOffAutomatically: async () => {} },
    }).run();
    return (await billFor(BILLS_CHURCH, day('2026-12-01')))?.status;
  };

  it.each([
    ['on and paying', PAYING, 'unpaid'],
    ['inside its Trial', IN_TRIAL, 'nothing-to-pay'],
  ])('gives no reason for a Module %s: its Bill is issued', async (_, trialStartDay, status) => {
    await build(trialStartDay);
    at('2026-11-20 12:00');

    expect(await told()).toEqual({ noBillReason: undefined, turningOff: [] });
    expect(await issuedOnThe1st()).toBe(status);
  });

  it('says no paid Module is on, and none is issued', async () => {
    await build(IN_TRIAL);
    at('2026-11-20 12:00');
    await turnOff();

    expect(await told()).toEqual({ noBillReason: 'no-module', turningOff: [] });
    expect(await issuedOnThe1st()).toBeUndefined();
  });

  it.each([
    ['locked', { lockedSince: LOCKED_AT }],
    [
      'about to be, once a running block ends',
      { lockRequestedAt: LOCKED_AT, lockLatestAt: LOCKED_AT },
    ],
  ])('says the only Module on is %s, with how many Bills are overdue, and none is issued', async (_, lock) => {
    await build();
    await setLock(lock);
    at('2026-11-20 12:00');

    await late('2026-10');
    expect(await told()).toEqual({
      noBillReason: 'locked',
      turningOff: [],
      overdueBills: 1,
    });
    await late('2026-11');
    expect((await told()).overdueBills).toBe(2);
    expect(await issuedOnThe1st()).toBeUndefined();
  });

  it('issues it after all once the late Bill is paid before the 1st', async () => {
    await build();
    await setLock({ lockedSince: LOCKED_AT });
    await late('2026-10');
    at('2026-11-20 12:00');
    expect((await told()).noBillReason).toBe('locked');

    await payUnpaidBills({
      churchId: BILLS_CHURCH,
      paidOn: day('2026-11-20'),
    });
    await setLock({});

    expect(await told()).toEqual({ noBillReason: undefined, turningOff: [] });
    expect(await issuedOnThe1st()).toBe('unpaid');
  });

  it('gives no reason for a late Bill that has locked nothing yet: one is still issued', async () => {
    await build();
    await late('2026-11');
    at('2026-11-20 12:00');

    expect(await told()).toEqual({ noBillReason: undefined, turningOff: [] });
    expect(await issuedOnThe1st()).toBe('unpaid');
  });

  it('names the day a turn-off applies, with a R$ 0 Bill still issued', async () => {
    await build();
    at('2026-11-20 12:00');
    await turnOff();

    expect(await told()).toEqual({
      noBillReason: undefined,
      turningOff: [{ module: 'scheduling', day: '2026-12-01' }],
    });
    expect(await issuedOnThe1st()).toBe('nothing-to-pay');
  });

  it('names that day in the Church’s time zone, a day ahead of UTC', async () => {
    await build(PAYING, 'Pacific/Kiritimati');
    at('2026-11-20 12:00');
    await turnOff();

    expect((await told()).turningOff).toEqual([
      { module: 'scheduling', day: '2026-12-01' },
    ]);
  });

  it('says a turn-off a running block holds is over before the 1st, with no day', async () => {
    await build(IN_TRIAL);
    // 11:00 to 13:00 on 20/11: `NOW` is 07:00 on 01/11.
    const start = 19 * DAY_MS + 4 * HOUR_MS;
    await buildBlock({
      churchId: BILLS_CHURCH,
      start,
      end: start + 2 * HOUR_MS,
    });
    at('2026-11-20 12:00');
    await turnOff();

    expect(await told()).toEqual({
      noBillReason: 'turning-off',
      turningOff: [{ module: 'scheduling', day: null }],
    });
    await runTimedWorkAt(server, saoPaulo('2026-11-20 14:00'));
    expect((await told()).noBillReason).toBe('no-module');
    expect(await issuedOnThe1st()).toBeUndefined();
  });

  it('gives no reason while that block runs past the 1st: a R$ 0 Bill is issued', async () => {
    await build(IN_TRIAL);
    // 22:00 on 30/11 to 02:00 on 01/12.
    const start = 29 * DAY_MS + 15 * HOUR_MS;
    await buildBlock({
      churchId: BILLS_CHURCH,
      start,
      end: start + 4 * HOUR_MS,
    });
    at('2026-11-30 23:00');
    await turnOff();

    expect(await told()).toEqual({
      noBillReason: undefined,
      turningOff: [{ module: 'scheduling', day: null }],
    });
    expect(await issuedOnThe1st()).toBe('nothing-to-pay');
  });
});
