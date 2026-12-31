import { describe, expect, it } from 'vitest';
import { nextBillResponseSchema } from '@/modules/billing/api/dtos/next-bill.dto';

/** #1809's O3 example: a Trial over on 04/01 and a Lock on 25/01 charge 05/01–24/01. */
const LOCKED_LINE = {
  module: 'scheduling',
  kind: 'pro-rated',
  days: 20,
  unitPriceReais: 99,
  amountCentavos: 6387,
};

const billWith = (line: object) => ({
  issuedOn: '2027-02-01',
  dueOn: '2027-02-10',
  memberCount: 212,
  memberRange: { from: 151, upTo: 500 },
  lines: [line],
  notes: [{ module: 'scheduling', locked: true }],
  runningTrials: [],
  turningOff: [],
  listPrices: [
    {
      module: 'scheduling',
      isOn: true,
      rangePrices: [{ from: 151, upTo: 500, priceReais: 99 }],
    },
  ],
  totalCentavos: 6387,
});

describe('the next Bill response', () => {
  it('keeps the last day a locked Module is charged (O3, spec #1552)', () => {
    const bill = billWith({ ...LOCKED_LINE, throughDay: '2027-01-24' });

    expect(nextBillResponseSchema.parse(bill)).toEqual(bill);
  });

  it('has no last day on a line that runs to the month’s end', () => {
    const bill = billWith(LOCKED_LINE);

    expect(nextBillResponseSchema.parse(bill)).toEqual(bill);
  });
});
