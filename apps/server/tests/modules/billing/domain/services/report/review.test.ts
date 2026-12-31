import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { reviewLinesOf } from '@/modules/billing/domain/services/report/review';
import type {
  ReviewedBill,
  ReviewedPayment,
} from '@/modules/billing/domain/services/report/review.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });
const MARCH = day('2027-03-01');
const TODAY = day('2027-04-19');

const payment = (
  chargeId: string,
  kind: ReviewedPayment['kind'],
): ReviewedPayment => ({
  chargeId,
  kind,
  amountCentavos: 9900,
  happenedOn: day('2027-03-08'),
});

const linesOf = (bill: Partial<ReviewedBill>) =>
  reviewLinesOf({
    today: TODAY,
    bill: {
      month: MARCH,
      status: 'paid',
      forgivenReason: null,
      totalCentavos: 9900,
      payments: [],
      ...bill,
    },
  });

describe('reviewLinesOf', () => {
  it('gives a below_minimum Bill no line', () => {
    expect(
      linesOf({
        status: 'forgiven',
        forgivenReason: 'below_minimum',
        payments: [payment('a', 'paid')],
      }),
    ).toEqual([]);
  });

  it('refunds two of three standing payments: R$ 198,00', () => {
    expect(
      linesOf({
        payments: [
          payment('a', 'paid'),
          payment('b', 'paid-twice'),
          payment('c', 'paid-twice'),
        ],
      }),
    ).toEqual([{ kind: 'paid-twice', month: MARCH, amountCentavos: 19_800 }]);
  });

  it('does not count a payment lost to a chargeback', () => {
    expect(
      linesOf({
        payments: [
          payment('a', 'paid'),
          payment('b', 'paid-twice'),
          payment('a', 'chargeback-lost'),
        ],
      }),
    ).toEqual([]);
  });
});
