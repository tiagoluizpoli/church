import { timedJob } from '@church/db';
import {
  type Instant,
  millisecondsBetween,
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
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  auditsOf,
  buildBlock,
  buildModuleChurches,
  DAY_MS,
  dataRetentionTo,
  expectAuditTellsTheState,
  HOUR_MS,
  holdChurchLock,
  MINUTE_MS,
  moduleCalls,
  NO_DATA_RETENTION,
  NOW,
  OTHER_CHURCH,
  SEEDED_TRIAL,
  stateOf,
} from '@/tests/test-support/church-modules';
import { LAUNCH_PRICES, rangePricesOf } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { read, turn, cancel } = moduleCalls(() => server);

/** 12:00 on 10/12 in São Paulo: the seeded Trial ended on 30/11. */
const PAST_TRIAL = parseInstant({ value: '2026-12-10T15:00:00.000Z' });
/** 00:00 on 01/01 in São Paulo. */
const MONTH_END = parseInstant({ value: '2027-01-01T03:00:00.000Z' });
/** The month's end plus the longest wait, 24 hours with no setting. */
const LATEST = parseInstant({ value: '2027-01-02T03:00:00.000Z' });

const at = (instant: Instant, milliseconds = 0) =>
  parseInstant({
    value: new Date(Date.parse(instant) + milliseconds).toISOString(),
  });
/** A block's start or end, which `buildBlock` counts from `NOW`. */
const fromNow = (instant: Instant, milliseconds = 0) =>
  millisecondsBetween({ start: NOW, end: at(instant, milliseconds) });

const PRICED = {
  listPriceReais: 50,
  rangePrices: rangePricesOf(LAUNCH_PRICES),
  ...SEEDED_TRIAL,
  ...NO_DATA_RETENTION,
  free: null,
};
const UNLOCKED = { locked: false, lockWaiting: false };
const ON = {
  module: 'scheduling',
  isOn: true,
  turningOff: null,
  ...UNLOCKED,
  ...PRICED,
};
const OFF = {
  module: 'scheduling',
  isOn: false,
  turningOff: null,
  ...UNLOCKED,
  ...PRICED,
  // Off on 30/11/2026 in São Paulo, already 01/12 in UTC.
  ...dataRetentionTo('2027-11-30'),
};
const WAITING = {
  ...ON,
  turningOff: {
    kind: 'requested',
    requestedAt: PAST_TRIAL,
    appliesNotBefore: MONTH_END,
    latestAt: LATEST,
  },
};

/** One tick of the server's own Timed work, with every job it runs. */
const runTimedWorkAt = async (instant: Instant) => {
  setTestClock({ instant });
  await server.root.timedWork.runner.runDue({ logError: () => {} });
};

const latestShown = async () =>
  (await read()).json().modules[0].turningOff?.latestAt;

const jobRow = async () =>
  (await db.select().from(timedJob)).find(
    ({ name }) => name === 'modules.apply-turn-offs',
  );

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  // Built with the seeded Trial, which starts on the clock's day.
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  setTestClock({ instant: PAST_TRIAL });
});

afterEach(async () => {
  resetClock();
  await expectAuditTellsTheState();
  await expectAuditTellsTheState(OTHER_CHURCH);
});

describe('turning off a Module past its Trial', () => {
  it('waits for 00:00 on the 1st in the Church’s time zone, stays on, and is audited as asked', async () => {
    const res = await turn({ isOn: false });

    expect(res.statusCode).toBe(200);
    expect(res.json().modules).toEqual([WAITING]);
    expect((await read()).json().modules).toEqual([WAITING]);
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offRequestedAt: toDate({ instant: PAST_TRIAL }),
      offAppliesNotBefore: toDate({ instant: MONTH_END }),
      // Not due yet: the job's first due run sets it; the view plans it.
      offLatestAt: null,
      offRequestedById: 'ada',
    });
    expect(await auditsOf()).toEqual([
      expect.objectContaining({
        actorId: 'ada',
        action: 'module_turn_off_requested',
        details: { module: 'scheduling', appliesNotBefore: MONTH_END },
        timestamp: toDate({ instant: PAST_TRIAL }),
      }),
    ]);
  });

  it('applies at once during the Trial, late on its last day in São Paulo', async () => {
    // 23:00 on 30/11 in São Paulo is already 01/12 in UTC.
    setTestClock({
      instant: parseInstant({ value: '2026-12-01T02:00:00.000Z' }),
    });

    const res = await turn({ isOn: false });

    expect(res.json().modules).toEqual([OFF]);
  });

  it('can be cancelled until it applies, and then never applies', async () => {
    await turn({ isOn: false });
    // 23:59 on 31/12 in São Paulo.
    setTestClock({ instant: at(MONTH_END, -MINUTE_MS) });

    expect((await cancel({ as: 'abe' })).statusCode).toBe(204);
    expect((await read()).json().modules).toEqual([ON]);

    await runTimedWorkAt(LATEST);
    expect((await stateOf())?.isOn).toBe(true);
  });

  it('is left alone by asking for on while it waits', async () => {
    await turn({ isOn: false });

    expect((await turn({ as: 'olga', isOn: true })).json().modules).toEqual([
      WAITING,
    ]);
  });
});

describe('the turn-offs job, with one waiting for the month’s end', () => {
  beforeEach(async () => {
    await turn({ as: 'abe', isOn: false });
  });

  it('applies nothing before the 1st, then applies it at the first run from 00:00, named after who asked', async () => {
    await runTimedWorkAt(at(MONTH_END, -MINUTE_MS));
    expect((await stateOf())?.isOn).toBe(true);

    await runTimedWorkAt(MONTH_END);

    expect(await stateOf()).toMatchObject({
      isOn: false,
      changedAt: toDate({ instant: MONTH_END }),
      offRequestedAt: null,
      offAppliesNotBefore: null,
      offLatestAt: null,
    });
    expect((await auditsOf()).at(-1)).toMatchObject({
      actorId: 'abe',
      action: 'module_turned_off',
      details: { module: 'scheduling' },
      timestamp: toDate({ instant: MONTH_END }),
    });
  });

  it('on the 1st waits for a running block, and applies when it ends', async () => {
    await buildBlock({
      start: fromNow(MONTH_END, -HOUR_MS),
      end: fromNow(MONTH_END, 2 * HOUR_MS),
    });

    await runTimedWorkAt(at(MONTH_END, 2 * HOUR_MS - MINUTE_MS));
    expect((await stateOf())?.isOn).toBe(true);

    await runTimedWorkAt(at(MONTH_END, 2 * HOUR_MS));
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('applies at its latest time with a block still running, its first due run on time', async () => {
    await buildBlock({
      start: fromNow(MONTH_END, -HOUR_MS),
      end: fromNow(LATEST, HOUR_MS),
    });

    await runTimedWorkAt(MONTH_END);
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offLatestAt: toDate({ instant: LATEST }),
    });
    await runTimedWorkAt(at(LATEST, -MINUTE_MS));
    expect((await stateOf())?.isOn).toBe(true);

    await runTimedWorkAt(LATEST);
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('gets its latest time from the first due run, late after the server was down, and keeps it', async () => {
    const late = at(MONTH_END, 15 * DAY_MS);
    const latest = at(late, DAY_MS);
    await buildBlock({
      start: fromNow(late, -HOUR_MS),
      end: fromNow(latest, HOUR_MS),
    });

    await runTimedWorkAt(late);
    expect(await stateOf()).toMatchObject({
      isOn: true,
      offLatestAt: toDate({ instant: latest }),
    });
    expect(await latestShown()).toBe(latest);

    // Later runs move nothing, the block still running.
    await runTimedWorkAt(at(late, HOUR_MS));
    expect((await stateOf())?.offLatestAt).toEqual(toDate({ instant: latest }));

    await runTimedWorkAt(at(latest, -MINUTE_MS));
    expect((await stateOf())?.isOn).toBe(true);
    await runTimedWorkAt(latest);
    expect((await stateOf())?.isOn).toBe(false);
  });

  it('never looks at the Church before the 1st, so a held lock fails nothing', async () => {
    const release = await holdChurchLock();
    try {
      await runTimedWorkAt(at(MONTH_END, -MINUTE_MS));
      expect(await jobRow()).toMatchObject({ attempts: 0, lastError: null });

      await runTimedWorkAt(MONTH_END);
      expect(await jobRow()).toMatchObject({ attempts: 1 });
    } finally {
      await release();
    }
    expect((await stateOf())?.isOn).toBe(true);
  });
});
