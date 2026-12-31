import { member, memberCount, priceTable } from '@church/db';
import { m } from '@church/i18n/messages';
import { resetClock, setTestClock } from '@lunalabs/time';
import { and, eq, inArray } from 'drizzle-orm';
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
  actionsOf,
  buildModuleChurches,
  buildPerson,
  CHURCH,
  DAY_MS,
  dateAfter,
  moduleCalls,
  NO_DATA_RETENTION,
  NOW,
  neverTurnedOn,
  SEEDED_TRIAL,
  stateOf,
  trialsOf,
} from '@/tests/test-support/church-modules';
import {
  buildPrice,
  LAUNCH_PRICES,
  rangePricesOf,
} from '@/tests/test-support/price-table';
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
});

afterEach(() => {
  resetClock();
});

/** Olga, Ada, Abe and Pat: four `member` rows. */
const FIRST_RANGE = { memberCount: 4, memberRange: { from: 0, upTo: 150 } };

/** Never turned on: no record, no Trial. */
const turnOff = () => neverTurnedOn();

const deleteSchedulingPrices = () =>
  db.delete(priceTable).where(eq(priceTable.module, 'scheduling'));

/** Volunteer Scheduling's price for the first Range from `ms` after `NOW`. */
const priceFrom = (ms: number, priceReais: number) =>
  buildPrice({ memberRange: 1, priceReais, effectiveFrom: dateAfter(ms) });

describe("the list price for the Church's Member Range", () => {
  it.each([
    ['the Owner', 'olga'],
    ['an Admin', 'ada'],
  ])('%s reads the count, its Range and each paid Module’s price per month', async (_who, as) => {
    const res = await read({ as });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ...FIRST_RANGE,
      modules: [
        {
          module: 'scheduling',
          isOn: true,
          turningOff: null,
          locked: false,
          lockWaiting: false,
          listPriceReais: 50,
          rangePrices: rangePricesOf(LAUNCH_PRICES),
          ...SEEDED_TRIAL,
          ...NO_DATA_RETENTION,
          free: null,
        },
      ],
      openCycles: [],
      // Accepted by the seed builder; only the Owner may accept them.
      terms: {
        version: '1',
        isAccepted: true,
        mayAccept: as === 'olga',
        announced: null,
      },
      turnOnBlocked: false,
    });
  });

  it('counts every member row live before the month’s first count, and the next Range has its own price', async () => {
    for (let index = 0; index < 147; index += 1) {
      await buildPerson({ key: `p${index}` });
    }

    expect((await read()).json()).toMatchObject({
      memberCount: 151,
      memberRange: { from: 151, upTo: 500 },
      modules: [{ module: 'scheduling', listPriceReais: 99 }],
    });

    await db.delete(member).where(eq(member.userId, 'p0'));

    expect((await read()).json()).toMatchObject({
      memberCount: 150,
      memberRange: { from: 0, upTo: 150 },
      modules: [{ module: 'scheduling', listPriceReais: 50 }],
    });
  });

  it('keeps this month’s highest count once counted: a departure keeps the Range', async () => {
    for (let index = 0; index < 147; index += 1) {
      await buildPerson({ key: `p${index}` });
    }
    // The server's own Timed work, with the count job wired in.
    await server.root.timedWork.runner.runDue({ logError: () => {} });
    await db.delete(member).where(eq(member.userId, 'p0'));

    expect((await read()).json()).toMatchObject({
      memberCount: 151,
      memberRange: { from: 151, upTo: 500 },
      modules: [{ module: 'scheduling', listPriceReais: 99 }],
    });
  });

  it('uses a live count for a Church that shrank across the 1st, never last month’s highest', async () => {
    // NOW is 07:00 on 01/11 in São Paulo: October was counted, November not yet.
    await db.insert(memberCount).values({
      churchId: CHURCH,
      month: new Date('2026-10-01T00:00:00.000Z'),
      highestCount: 151,
      countedAt: new Date('2026-10-31T12:00:00.000Z'),
    });

    expect((await read()).json()).toMatchObject({
      ...FIRST_RANGE,
      modules: [{ module: 'scheduling', listPriceReais: 50 }],
    });
  });

  it('reads the latest price in effect: never one that starts later', async () => {
    await priceFrom(-DAY_MS, 60);
    await priceFrom(-1, 65);
    await priceFrom(1, 70);
    await priceFrom(30 * DAY_MS, 80);

    expect((await read()).json().modules[0].listPriceReais).toBe(65);

    await priceFrom(0, 66);
    expect((await read()).json().modules[0].listPriceReais).toBe(66);
  });

  it('lists every Range’s price in effect: the latest, never an announced one, null with none', async () => {
    await db
      .delete(priceTable)
      .where(
        and(
          eq(priceTable.module, 'scheduling'),
          inArray(priceTable.memberRange, [4, 5]),
        ),
      );
    await priceFrom(-DAY_MS, 60);
    for (const memberRange of [2, 5]) {
      await buildPrice({
        memberRange,
        priceReais: 999,
        effectiveFrom: dateAfter(1),
      });
    }

    const [scheduling] = (await read()).json().modules;
    expect(scheduling.rangePrices).toEqual(
      rangePricesOf([60, 99, 139, null, null, 376]),
    );
    expect(scheduling.listPriceReais).toBe(60);

    for (let index = 0; index < 147; index += 1) {
      await buildPerson({ key: `p${index}` });
    }
    const [grown] = (await read()).json().modules;
    expect(grown.rangePrices).toEqual(scheduling.rangePrices);
    expect(grown.listPriceReais).toBe(99);
  });

  it('answers no price when none is in effect for the Range', async () => {
    await deleteSchedulingPrices();
    await priceFrom(DAY_MS, 70);
    await buildPrice({
      memberRange: 2,
      priceReais: 99,
      effectiveFrom: dateAfter(-DAY_MS),
    });

    expect((await read()).json().modules[0].listPriceReais).toBeNull();
  });
});

describe('a paid Module with no price in effect', () => {
  it.each([
    ['no price at all', deleteSchedulingPrices],
    [
      'only a price that starts later',
      async () => {
        await deleteSchedulingPrices();
        await priceFrom(1, 50);
      },
    ],
    [
      "only another Range's price",
      async () => {
        await db
          .delete(priceTable)
          .where(
            and(
              eq(priceTable.module, 'scheduling'),
              eq(priceTable.memberRange, 1),
            ),
          );
      },
    ],
  ])('is refused with %s, and nothing changes', async (_case, removePrice) => {
    await turnOff();
    await removePrice();

    const res = await turn({ as: 'olga', isOn: true });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: 'MODULE_PRICE_MISSING',
      message: m.error_module_price_missing({}, { locale: 'pt-BR' }),
    });
    expect(await stateOf()).toBeUndefined();
    expect(await trialsOf()).toEqual([]);
    expect(await actionsOf()).toEqual([]);
  });

  it('turns on once a price is in effect', async () => {
    await turnOff();
    await deleteSchedulingPrices();
    await priceFrom(0, 50);

    const res = await turn({ as: 'olga', isOn: true });

    expect(res.statusCode).toBe(200);
    expect((await stateOf())?.isOn).toBe(true);
  });

  it('still turns off with no price', async () => {
    await deleteSchedulingPrices();

    const res = await turn({ isOn: false });

    expect(res.statusCode).toBe(200);
    expect((await stateOf())?.isOn).toBe(false);
  });
});
