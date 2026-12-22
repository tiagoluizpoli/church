import {
  type CalendarDay,
  type Instant,
  parseCalendarDay,
  parseInstant,
} from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { nextBillOf } from '@/modules/billing/domain/services/bill/next-bill';
import type {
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
  ...state,
});

const billOf = (
  modules: NextBillModule[],
  { at = AT, prices = PRICES }: { at?: Instant; prices?: BillPrice[] } = {},
) =>
  nextBillOf({ at, timeZone: SAO_PAULO, memberCount: COUNT, modules, prices });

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
