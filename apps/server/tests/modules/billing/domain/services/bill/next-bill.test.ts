import {
  type CalendarDay,
  type Instant,
  parseCalendarDay,
  parseInstant,
} from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { BillPriceMissingError } from '@/modules/billing/domain/errors/bill-price-missing-error';
import {
  lockedFromOf,
  nextBillOf,
  noBillReasonOf,
} from '@/modules/billing/domain/services/bill/next-bill';
import type {
  BilledThisMonth,
  BillPrice,
  NextBillModule,
} from '@/modules/billing/domain/services/bill/next-bill.types';

const SAO_PAULO = 'America/Sao_Paulo';
const instant = (value: string): Instant => parseInstant({ value });
const day = (value: string): CalendarDay => parseCalendarDay({ value });

/** 12:00 on 20/12 in São Paulo: the next Bill is issued on 01/01/2027. */
const AT = instant('2026-12-20T15:00:00.000Z');
/** 00:00 on 01/01/2027 in São Paulo. */
const NEW_YEAR = instant('2027-01-01T03:00:00.000Z');
/** 212 members: the second Range, 151–500. */
const COUNT = 212;

const price = (
  module: string,
  priceReais: number,
  effectiveFrom = '2026-01-01T03:00:00.000Z',
): BillPrice => ({
  module,
  memberRange: 2,
  priceReais,
  effectiveFrom: instant(effectiveFrom),
});

/** Scheduling's launch prices for the first two Ranges. */
const PRICES = [
  { ...price('scheduling', 50), memberRange: 1 },
  price('scheduling', 99),
];

const scheduling = (state: Partial<NextBillModule>): NextBillModule => ({
  module: 'scheduling',
  isOn: true,
  offAppliesNotBefore: null,
  chargeableFrom: day('2026-11-01'),
  lockedFrom: null,
  ...state,
});

/** Free past the next Bill's 1st: on, with no line. */
const IN_TRIAL = scheduling({ chargeableFrom: day('2027-01-20') });

const billOf = (
  modules: NextBillModule[],
  { at = AT, prices = PRICES }: { at?: Instant; prices?: BillPrice[] } = {},
) =>
  nextBillOf({
    at,
    timeZone: SAO_PAULO,
    memberCount: COUNT,
    modules,
    prices,
    // B2's cases: no Billed-month row this month, so no day counts as covered.
    billedThisMonth: null,
  });

const FULL_JANUARY = {
  module: 'scheduling',
  kind: 'full',
  days: 31,
  unitPriceReais: 99,
  amountCentavos: 9900,
};

describe('the next Bill', () => {
  it('is issued on the 1st of next month, due on the 10th, at the Range of this month’s count', () => {
    expect(billOf([])).toEqual({
      issuedOn: '2027-01-01',
      dueOn: '2027-01-10',
      memberCount: 212,
      memberRange: { position: 2, from: 151, upTo: 500 },
      lines: [],
      notes: [],
      totalCentavos: 0,
    });
  });

  it('has a full line for a Module on and past its Trial on the 1st', () => {
    const bill = billOf([scheduling({})]);

    expect(bill.lines).toEqual([FULL_JANUARY]);
    expect(bill.totalCentavos).toBe(9900);
  });

  it('adds a pro-rated line for this month, at the next Bill’s Range, for one that started costing money this month', () => {
    const bill = billOf([scheduling({ chargeableFrom: day('2026-12-28') })]);

    expect(bill.lines).toEqual([
      {
        module: 'scheduling',
        kind: 'pro-rated',
        days: 4,
        unitPriceReais: 99,
        amountCentavos: 1277,
      },
      FULL_JANUARY,
    ]);
    expect(bill.totalCentavos).toBe(11177);
  });

  it('charges only the pro-rated part of one turned on and off in the same month', () => {
    const bill = billOf([
      scheduling({
        chargeableFrom: day('2026-12-10'),
        offAppliesNotBefore: NEW_YEAR,
      }),
    ]);

    expect(bill.lines).toEqual([
      {
        module: 'scheduling',
        kind: 'pro-rated',
        days: 22,
        unitPriceReais: 99,
        amountCentavos: 7026,
      },
    ]);
    expect(bill.totalCentavos).toBe(7026);
  });

  it('has no full line for a month-end turn-off waiting', () => {
    expect(billOf([scheduling({ offAppliesNotBefore: NEW_YEAR })])).toEqual(
      expect.objectContaining({ lines: [], totalCentavos: 0 }),
    );
  });

  it('gives a note, not a line, for a Trial ending next month: it names the Bill where charging starts', () => {
    const bill = billOf([scheduling({ chargeableFrom: day('2027-01-19') })]);

    expect(bill.lines).toEqual([]);
    expect(bill.notes).toEqual([
      {
        module: 'scheduling',
        chargeableFrom: '2027-01-19',
        firstBillOn: '2027-02-01',
      },
    ]);
  });

  it('gives a full line only for a Trial whose last day is the month’s last', () => {
    const bill = billOf([scheduling({ chargeableFrom: day('2027-01-01') })]);

    expect(bill.lines).toEqual([FULL_JANUARY]);
    expect(bill.notes).toEqual([]);
  });

  it('does not charge a turn-off held past midnight by a running block for the new month', () => {
    // 02:00 on 01/01 in São Paulo: the month-end turn-off waits for a block.
    const bill = billOf([scheduling({ offAppliesNotBefore: NEW_YEAR })], {
      at: instant('2027-01-01T05:00:00.000Z'),
    });

    expect(bill.issuedOn).toBe('2027-02-01');
    expect(bill.lines).toEqual([]);
    expect(bill.totalCentavos).toBe(0);
  });

  it('does not charge the rest of a Trial’s month to one turning off inside it', () => {
    // Asked during the Trial while a block runs: it applies once the block ends.
    const bill = billOf([
      scheduling({
        chargeableFrom: day('2026-12-28'),
        offAppliesNotBefore: AT,
      }),
    ]);

    expect(bill.lines).toEqual([]);
    expect(bill.notes).toEqual([]);
  });

  it('charges nothing for a Module that is off', () => {
    expect(billOf([scheduling({ isOn: false })]).lines).toEqual([]);
  });

  it('keeps on each line the price in effect on the issue date', () => {
    const prices = [
      ...PRICES,
      price('scheduling', 120, '2026-12-25T03:00:00.000Z'),
      price('scheduling', 150, '2027-01-02T03:00:00.000Z'),
    ];

    const bill = billOf([scheduling({ chargeableFrom: day('2026-12-28') })], {
      prices,
    });

    expect(bill.lines).toEqual([
      {
        module: 'scheduling',
        kind: 'pro-rated',
        days: 4,
        unitPriceReais: 120,
        amountCentavos: 1548,
      },
      { ...FULL_JANUARY, unitPriceReais: 120, amountCentavos: 12000 },
    ]);
  });

  it('rounds each line, never the total', () => {
    const bill = billOf(
      ['kids', 'scheduling'].map((module) => ({
        module,
        isOn: true,
        chargeableFrom: day('2026-12-28'),
        offAppliesNotBefore: NEW_YEAR,
        lockedFrom: null,
      })),
      { prices: [price('kids', 69), price('scheduling', 99)] },
    );

    // R$ 8,9032… + R$ 12,7742… is R$ 21,6774…, but each line rounds first.
    expect(bill.lines.map(({ amountCentavos }) => amountCentavos)).toEqual([
      890, 1277,
    ]);
    expect(bill.totalCentavos).toBe(2167);
  });
});

/** 23:59:59.999 on 31/03/2027 in São Paulo: April's Bill is issued as of it. */
const APRIL_AS_OF = instant('2027-04-01T02:59:59.999Z');
/** 23:59:59.999 on 30/04/2027 in São Paulo: May's Bill is issued as of it. */
const MAY_AS_OF = instant('2027-05-01T02:59:59.999Z');
/** 00:00 on 01/04/2027 in São Paulo. */
const APRIL_FIRST = instant('2027-04-01T03:00:00.000Z');

/** This month's Billed-month row, its Bill covering these days. */
const billed = (
  ...lines: { firstDay: string; lastDay: string }[]
): BilledThisMonth => ({
  lines: lines.map(({ firstDay, lastDay }) => ({
    module: 'scheduling',
    firstDay: day(firstDay),
    lastDay: day(lastDay),
  })),
});

const coveredBillOf = (
  modules: NextBillModule[],
  {
    at,
    billedThisMonth,
    prices = PRICES,
  }: {
    at: Instant;
    billedThisMonth: BilledThisMonth | null;
    prices?: BillPrice[];
  },
) =>
  nextBillOf({
    at,
    timeZone: SAO_PAULO,
    memberCount: COUNT,
    modules,
    prices,
    billedThisMonth,
  });

const proRated = (
  days: number,
  amountCentavos: number,
  unitPriceReais = 99,
) => ({
  module: 'scheduling',
  kind: 'pro-rated',
  days,
  unitPriceReais,
  amountCentavos,
});

const full = (days: number, unitPriceReais = 99) => ({
  module: 'scheduling',
  kind: 'full',
  days,
  unitPriceReais,
  amountCentavos: unitPriceReais * 100,
});

describe('the covered-days rule', () => {
  it('leaves B2’s calculation as it is without a Billed-month row this month', () => {
    // Case 9's data: chargeable from 01/03, which B2 never charges for March.
    const bill = coveredBillOf(
      [scheduling({ chargeableFrom: day('2027-03-01') })],
      { at: APRIL_AS_OF, billedThisMonth: null },
    );

    expect(bill.lines).toEqual([full(30)]);
    expect(bill.totalCentavos).toBe(9900);
  });

  it('charges this month’s days no Bill covered: from 01/03 after a March with no Bill', () => {
    const bill = coveredBillOf(
      [scheduling({ chargeableFrom: day('2027-03-01') })],
      { at: APRIL_AS_OF, billedThisMonth: billed() },
    );

    // 9900 × 31 / 31, and the full April line.
    expect(bill.lines).toEqual([proRated(31, 9900), full(30)]);
    expect(bill.totalCentavos).toBe(19800);
  });

  it('adds nothing for a month this month’s Bill covered whole', () => {
    const bill = coveredBillOf(
      [scheduling({ chargeableFrom: day('2027-03-01') })],
      {
        at: APRIL_AS_OF,
        billedThisMonth: billed({
          firstDay: '2027-03-01',
          lastDay: '2027-03-31',
        }),
      },
    );

    expect(bill.lines).toEqual([full(30)]);
    expect(bill.totalCentavos).toBe(9900);
  });

  it('starts at the day it costs money from when that is later: a Trial ending on 14/03', () => {
    const bill = coveredBillOf(
      [scheduling({ chargeableFrom: day('2027-03-15') })],
      { at: APRIL_AS_OF, billedThisMonth: billed() },
    );

    // 9900 × 17 / 31 = 5429,03… → 5429.
    expect(bill.lines).toEqual([proRated(17, 5429), full(30)]);
    expect(bill.totalCentavos).toBe(15329);
  });

  it('charges only the uncovered part of a Module whose month-end turn-off waits (case a)', () => {
    const bill = coveredBillOf(
      [
        scheduling({
          chargeableFrom: day('2027-03-15'),
          offAppliesNotBefore: APRIL_FIRST,
        }),
      ],
      { at: APRIL_AS_OF, billedThisMonth: billed() },
    );

    expect(bill.lines).toEqual([proRated(17, 5429)]);
    expect(bill.totalCentavos).toBe(5429);
  });

  it('charges all of April on May’s Bill when April’s Bill had no line for it (case d)', () => {
    const bill = coveredBillOf([scheduling({})], {
      at: MAY_AS_OF,
      billedThisMonth: billed(),
    });

    // 9900 × 30 / 30, and the full May line.
    expect(bill.lines).toEqual([proRated(30, 9900), full(31)]);
    expect(bill.totalCentavos).toBe(19800);
  });

  it('never charges the hours a turn-off waited past midnight for a running block', () => {
    // 02:00 on 01/04: the month-end turn-off still waits for a block.
    const bill = coveredBillOf(
      [scheduling({ offAppliesNotBefore: APRIL_FIRST })],
      {
        at: instant('2027-04-01T05:00:00.000Z'),
        billedThisMonth: billed(),
      },
    );

    expect(bill.issuedOn).toBe('2027-05-01');
    expect(bill.lines).toEqual([]);
    expect(bill.totalCentavos).toBe(0);
  });

  it('prices the line at the next Bill’s price, with no split by day', () => {
    // 11900 from 25/04; the Trial's last day is 19/04.
    const prices = [
      ...PRICES,
      price('scheduling', 119, '2027-04-25T03:00:00.000Z'),
    ];

    const bill = coveredBillOf(
      [scheduling({ chargeableFrom: day('2027-04-20') })],
      { at: MAY_AS_OF, billedThisMonth: billed(), prices },
    );

    // 11900 × 11 / 30 = 4363,33… → 4363.
    expect(bill.lines).toEqual([proRated(11, 4363, 119), full(31, 119)]);
    expect(bill.totalCentavos).toBe(16263);
  });
});

describe('a missing price', () => {
  it('is refused, never a Bill without its line', () => {
    const kids = scheduling({ module: 'kids' });

    expect(() => billOf([kids])).toThrow(
      new BillPriceMissingError({ module: 'kids', memberRange: 2 }),
    );
  });

  it('is not asked for a Module that gets no line', () => {
    const kids = scheduling({ module: 'kids', offAppliesNotBefore: NEW_YEAR });

    expect(billOf([kids]).lines).toEqual([]);
  });
});

describe('the price on the Bill’s 1st', () => {
  // May's price from 03:00Z on 01/05: 00:00 in São Paulo, 01:00 in Noronha.
  const prices = [
    ...PRICES,
    price('scheduling', 119, '2027-05-01T03:00:00.000Z'),
  ];

  it('is May’s price for a Church in São Paulo', () => {
    const bill = coveredBillOf([scheduling({})], {
      at: MAY_AS_OF,
      billedThisMonth: null,
      prices,
    });

    expect(bill.lines).toEqual([full(31, 119)]);
  });

  it('is not yet May’s price for a Church in Noronha, whose 1st starts at 02:00Z', () => {
    const bill = nextBillOf({
      // 23:59:59.999 on 30/04 in Noronha (UTC−2).
      at: instant('2027-05-01T01:59:59.999Z'),
      timeZone: 'America/Noronha',
      memberCount: COUNT,
      modules: [scheduling({})],
      prices,
      billedThisMonth: null,
    });

    expect(bill.lines).toEqual([full(31)]);
  });
});

/** 23:59:59.999 on 31/01/2027 in São Paulo: February's Bill is issued as of it. */
const FEBRUARY_AS_OF = instant('2027-02-01T02:59:59.999Z');
/** 00:00 on Mon 25/01/2027 in São Paulo: the Lock date of a Bill due Sun 10/01. */
const LOCKED_25_01 = instant('2027-01-25T03:00:00.000Z');
/** January's Bill had no line for a Module still in its Trial on 01/01. */
const JANUARY_WITHOUT_IT: BilledThisMonth = { lines: [] };
/** January's Bill covered the whole month. */
const JANUARY_COVERED = billed({
  firstDay: '2027-01-01',
  lastDay: '2027-01-31',
});
const LOCKED_NOTE = { module: 'scheduling', locked: true };

describe('a locked Module on the next Bill (spec #1552, O3)', () => {
  it('charges 05/01–24/01 alone, R$ 63,87, for a Trial over on 04/01 and a Lock on 25/01, with the note', () => {
    const bill = coveredBillOf(
      [
        scheduling({
          chargeableFrom: day('2027-01-05'),
          lockedFrom: LOCKED_25_01,
        }),
      ],
      { at: FEBRUARY_AS_OF, billedThisMonth: JANUARY_WITHOUT_IT },
    );

    // 20 of 31 days at R$ 99: (2 × 9900 × 20 + 31) / 62 = 6387.6…, floored half-up to 6387.
    expect(bill.lines).toEqual([
      { ...proRated(20, 6387), throughDay: '2027-01-24' },
    ]);
    expect(bill.totalCentavos).toBe(6387);
    expect(bill.notes).toEqual([LOCKED_NOTE]);
  });

  it('charges each locked Module its own 05/01–24/01: two lines of R$ 63,87', () => {
    const locked = {
      chargeableFrom: day('2027-01-05'),
      lockedFrom: LOCKED_25_01,
    };
    const bill = coveredBillOf(
      [scheduling({ ...locked, module: 'kids' }), scheduling(locked)],
      {
        at: FEBRUARY_AS_OF,
        billedThisMonth: JANUARY_WITHOUT_IT,
        // A made-up second paid Module at Scheduling's price.
        prices: [...PRICES, price('kids', 99)],
      },
    );

    expect(bill.lines).toEqual([
      { ...proRated(20, 6387), module: 'kids', throughDay: '2027-01-24' },
      { ...proRated(20, 6387), throughDay: '2027-01-24' },
    ]);
    // 6387 + 6387.
    expect(bill.totalCentavos).toBe(12774);
  });

  it('has no line for a Trial ending 27/01: it costs money from 28/01, after the day before the Lock', () => {
    const bill = coveredBillOf(
      [
        scheduling({
          chargeableFrom: day('2027-01-28'),
          lockedFrom: LOCKED_25_01,
        }),
      ],
      { at: FEBRUARY_AS_OF, billedThisMonth: JANUARY_WITHOUT_IT },
    );

    expect(bill.lines).toEqual([]);
    expect(bill.totalCentavos).toBe(0);
    expect(bill.notes).toEqual([LOCKED_NOTE]);
  });

  it('has no line, and no Bill to pay, when January was covered and the Lock waits from Sun 31/01 21:45', () => {
    const bill = coveredBillOf(
      [scheduling({ lockedFrom: instant('2027-02-01T00:45:00.000Z') })],
      { at: FEBRUARY_AS_OF, billedThisMonth: JANUARY_COVERED },
    );

    expect(bill.lines).toEqual([]);
    expect(bill.totalCentavos).toBe(0);
    expect(bill.notes).toEqual([LOCKED_NOTE]);
  });

  it('keeps the full line of a Lock asked after the Bill’s instant: the Bill stands', () => {
    const bill = coveredBillOf(
      [scheduling({ lockedFrom: instant('2027-02-01T03:00:00.000Z') })],
      { at: FEBRUARY_AS_OF, billedThisMonth: JANUARY_COVERED },
    );

    expect(bill.lines).toEqual([full(28)]);
    expect(bill.totalCentavos).toBe(9900);
    expect(bill.notes).toEqual([]);
  });

  it('gives a locked Module in its Trial the Lock note alone, never the Trial’s', () => {
    const bill = coveredBillOf(
      [
        scheduling({
          chargeableFrom: day('2027-03-01'),
          lockedFrom: LOCKED_25_01,
        }),
      ],
      { at: FEBRUARY_AS_OF, billedThisMonth: JANUARY_COVERED },
    );

    expect(bill.lines).toEqual([]);
    expect(bill.notes).toEqual([LOCKED_NOTE]);
  });
});

describe('why a month gets no Bill (#2058)', () => {
  const off = scheduling({ isOn: false });
  const locked = scheduling({
    module: 'kids',
    lockedFrom: instant('2026-12-01T03:00:00.000Z'),
  });
  const reasonOf = (modules: NextBillModule[], goingOff: string[] = []) =>
    noBillReasonOf({ bill: billOf(modules), modules, goingOff });

  it.each([
    ['none on', [off], [], 'no-module'],
    ['one off, one locked', [off, locked], [], 'locked'],
    ['one off by the 1st', [IN_TRIAL], ['scheduling'], 'turning-off'],
    [
      'one off by the 1st, one locked',
      [IN_TRIAL, locked],
      ['scheduling'],
      'locked',
    ],
    ['one in its Trial, one locked', [IN_TRIAL, locked], [], null],
    ['one charged', [scheduling({})], [], null],
  ])('%s', (_, modules, goingOff, reason) => {
    expect(reasonOf(modules, goingOff)).toBe(reason);
  });
});

describe('when a Module counts as locked', () => {
  const waiting = {
    requestedAt: instant('2027-01-31T12:00:00.000Z'),
    latestAt: instant('2027-02-01T12:00:00.000Z'),
  };

  it('is when its Lock applied, before when it was asked', () => {
    expect(
      lockedFromOf({
        state: { lockedSince: LOCKED_25_01, lockWaiting: waiting },
      }),
    ).toBe(LOCKED_25_01);
  });

  it('is when a waiting Lock was asked', () => {
    expect(
      lockedFromOf({ state: { lockedSince: null, lockWaiting: waiting } }),
    ).toBe(waiting.requestedAt);
  });

  it('is never for a Module with neither, or with no row', () => {
    expect(
      lockedFromOf({ state: { lockedSince: null, lockWaiting: null } }),
    ).toBeNull();
    expect(lockedFromOf({ state: undefined })).toBeNull();
  });
});

describe('a month a Courtesy left without a Bill (spec #1554)', () => {
  const freeMarchBillOf = (billedThisMonth: BilledThisMonth | null) =>
    nextBillOf({
      at: APRIL_AS_OF,
      timeZone: SAO_PAULO,
      memberCount: COUNT,
      modules: [scheduling({ chargeableFrom: day('2027-03-01') })],
      prices: PRICES,
      billedThisMonth,
      thisMonthFree: true,
    });

  it.each([
    ['its Billed-month row with no Bill', billed()],
    ['no Billed-month row at all', null],
  ])('counts as covered with %s: only the full next month', (_case, row) => {
    const bill = freeMarchBillOf(row);

    expect(bill.lines).toEqual([full(30)]);
    expect(bill.totalCentavos).toBe(9900);
  });
});
