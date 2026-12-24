import {
  type CalendarDay,
  parseCalendarDay,
  parseInstant,
} from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  graceTimelineStartOf,
  isOverdue,
  ON_TIME_CLEARING_BUSINESS_DAYS,
  overdueFromOf,
  unpaidBillFactsOf,
} from '@/modules/billing/domain/services/grace/overdue';
import type {
  OverdueBillFacts,
  StoredUnpaidBill,
} from '@/modules/billing/domain/services/grace/overdue.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });

const unpaid = (facts: Partial<OverdueBillFacts>): OverdueBillFacts => ({
  status: 'unpaid',
  hasChurch: true,
  dueOn: day('2027-01-10'),
  hadPayerOnDueDay: true,
  firstChargeOn: day('2027-01-01'),
  reopenedOn: null,
  billingBackOn: null,
  ...facts,
});

const overdueFrom = (bill: OverdueBillFacts): CalendarDay | null => {
  const start = graceTimelineStartOf({ bill });
  return start && overdueFromOf({ start });
};

describe('the overdue rule', () => {
  it('waits two business days for a payment to clear', () => {
    expect(ON_TIME_CLEARING_BUSINESS_DAYS).toBe(2);
  });

  it('moves a Sunday due day to Monday: due Sun 10/01, overdue from Thu 14/01', () => {
    const bill = unpaid({ dueOn: day('2027-01-10') });

    expect(overdueFrom(bill)).toBe('2027-01-14');
    for (const today of [
      '2027-01-10',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
    ]) {
      expect(isOverdue({ bill, today: day(today) })).toBe(false);
    }
    expect(isOverdue({ bill, today: day('2027-01-14') })).toBe(true);
  });

  it('counts no holiday: due Wed 10/02, overdue from Sat 13/02 though Carnaval is 8–9/02', () => {
    const bill = unpaid({
      dueOn: day('2027-02-10'),
      firstChargeOn: day('2027-02-01'),
    });

    expect(overdueFrom(bill)).toBe('2027-02-13');
    expect(isOverdue({ bill, today: day('2027-02-12') })).toBe(false);
    expect(isOverdue({ bill, today: day('2027-02-13') })).toBe(true);
  });

  it('moves a Saturday due day to Monday: due Sat 10/04, overdue from Thu 15/04', () => {
    const bill = unpaid({
      dueOn: day('2027-04-10'),
      firstChargeOn: day('2027-04-01'),
    });

    expect(overdueFrom(bill)).toBe('2027-04-15');
    expect(isOverdue({ bill, today: day('2027-04-14') })).toBe(false);
  });

  it('keeps a late Bill’s due day: due Wed 24/03, overdue from Sat 27/03', () => {
    const bill = unpaid({
      dueOn: day('2027-03-24'),
      firstChargeOn: day('2027-03-15'),
    });

    expect(overdueFrom(bill)).toBe('2027-03-27');
  });

  it('starts when the first charge was created, for a payer it had by its due day', () => {
    const bill = unpaid({ firstChargeOn: day('2027-01-16') });

    expect(graceTimelineStartOf({ bill })).toEqual({
      startsOn: '2027-01-16',
      isReopened: false,
    });
    expect(overdueFrom(bill)).toBe('2027-01-21');
    expect(isOverdue({ bill, today: day('2027-01-20') })).toBe(false);
    expect(isOverdue({ bill, today: day('2027-01-21') })).toBe(true);
  });

  it('is never overdue for a payer still without a charge', () => {
    const bill = unpaid({ firstChargeOn: null });

    expect(graceTimelineStartOf({ bill })).toBeNull();
    expect(isOverdue({ bill, today: day('2027-01-20') })).toBe(false);
  });

  it('counts a Bill with no payer from its due day', () => {
    const bill = unpaid({ hadPayerOnDueDay: false, firstChargeOn: null });

    expect(overdueFrom(bill)).toBe('2027-01-14');
  });

  it('counts from the due day a payer given after it, charged or not yet', () => {
    for (const firstChargeOn of [null, day('2027-01-16')]) {
      const bill = unpaid({ hadPayerOnDueDay: false, firstChargeOn });

      expect(graceTimelineStartOf({ bill })).toEqual({
        startsOn: '2027-01-10',
        isReopened: false,
      });
      expect(isOverdue({ bill, today: day('2027-01-16') })).toBe(true);
    }
  });

  it('lets the due day win a tie with a reopen: reopened on its due day keeps the clearing window', () => {
    const bill = unpaid({ reopenedOn: day('2027-01-10') });

    expect(graceTimelineStartOf({ bill })).toEqual({
      startsOn: '2027-01-10',
      isReopened: false,
    });
    expect(isOverdue({ bill, today: day('2027-01-10') })).toBe(false);
    expect(overdueFrom(bill)).toBe('2027-01-14');
  });

  it('gives a reopened Bill no clearing window: refund learnt Fri 05/03, overdue that day', () => {
    const bill = unpaid({
      dueOn: day('2027-02-10'),
      firstChargeOn: day('2027-02-01'),
      reopenedOn: day('2027-03-05'),
    });

    expect(graceTimelineStartOf({ bill })).toEqual({
      startsOn: '2027-03-05',
      isReopened: true,
    });
    expect(isOverdue({ bill, today: day('2027-03-04') })).toBe(false);
    expect(isOverdue({ bill, today: day('2027-03-05') })).toBe(true);
  });

  it('keeps the clearing window when the due day comes after the reopen', () => {
    const bill = unpaid({
      dueOn: day('2027-01-10'),
      firstChargeOn: day('2027-01-01'),
      reopenedOn: day('2027-01-05'),
    });

    expect(graceTimelineStartOf({ bill })).toEqual({
      startsOn: '2027-01-10',
      isReopened: false,
    });
    expect(overdueFrom(bill)).toBe('2027-01-14');
  });

  it('is never overdue once forgiven, paid or with nothing to pay', () => {
    for (const status of ['forgiven', 'paid', 'nothing-to-pay'] as const) {
      const bill = unpaid({ status });

      expect(isOverdue({ bill, today: day('2027-03-01') })).toBe(false);
    }
  });

  describe('once billing came back on (#1912)', () => {
    it('starts again on that day, with its clearing days: back Wed 03/02, overdue from Sat 06/02', () => {
      const bill = unpaid({ billingBackOn: day('2027-02-03') });

      expect(graceTimelineStartOf({ bill })).toEqual({
        startsOn: '2027-02-03',
        isReopened: false,
      });
      expect(isOverdue({ bill, today: day('2027-02-05') })).toBe(false);
      expect(isOverdue({ bill, today: day('2027-02-06') })).toBe(true);
    });

    it('starts again a reopened Bill too, as any other', () => {
      const bill = unpaid({
        reopenedOn: day('2027-01-20'),
        billingBackOn: day('2027-02-03'),
      });

      expect(graceTimelineStartOf({ bill })).toEqual({
        startsOn: '2027-02-03',
        isReopened: false,
      });
    });

    it('moves nothing of a Bill due, or reopened, later', () => {
      const billingBackOn = day('2027-01-05');

      expect(graceTimelineStartOf({ bill: unpaid({ billingBackOn }) })).toEqual(
        { startsOn: '2027-01-10', isReopened: false },
      );
      expect(
        graceTimelineStartOf({
          bill: unpaid({ billingBackOn, reopenedOn: day('2027-02-01') }),
        }),
      ).toEqual({ startsOn: '2027-02-01', isReopened: true });
    });
  });

  it('is never overdue once its Church was deleted, even reopened by a refund', () => {
    const bill = unpaid({
      hasChurch: false,
      reopenedOn: day('2027-02-01'),
    });

    expect(graceTimelineStartOf({ bill })).toBeNull();
    expect(isOverdue({ bill, today: day('2027-03-01') })).toBe(false);
  });
});

describe('a stored unpaid Bill as the overdue rule reads it', () => {
  const instant = (value: string) => parseInstant({ value });
  const stored = (bill: Partial<StoredUnpaidBill>): StoredUnpaidBill => ({
    dueOn: day('2027-01-10'),
    hasPayer: true,
    payerAttachedAt: null,
    firstChargeAt: null,
    backToUnpaidAt: null,
    ...bill,
  });
  const factsOf = (bill: Partial<StoredUnpaidBill>) =>
    unpaidBillFactsOf({
      bill: stored(bill),
      timeZone: 'America/Sao_Paulo',
      backOnAt: null,
    });

  it('reads each instant as its day in the Church’s time zone', () => {
    // 01:30Z on 11/01 is still 10/01 in São Paulo.
    expect(
      factsOf({
        firstChargeAt: instant('2027-01-02T01:30:00.000Z'),
        backToUnpaidAt: instant('2027-03-04T01:30:00.000Z'),
      }),
    ).toEqual({
      status: 'unpaid',
      hasChurch: true,
      dueOn: day('2027-01-10'),
      hadPayerOnDueDay: true,
      firstChargeOn: day('2027-01-01'),
      reopenedOn: day('2027-03-03'),
      billingBackOn: null,
    });
  });

  it('reads the moment billing came back on as its day there too', () => {
    const { billingBackOn } = unpaidBillFactsOf({
      bill: stored({}),
      timeZone: 'America/Sao_Paulo',
      backOnAt: instant('2027-02-04T01:30:00.000Z'),
    });

    expect(billingBackOn).toBe('2027-02-03');
  });

  it('had a payer on its due day when issued with one, or given one by that day', () => {
    expect(factsOf({}).hadPayerOnDueDay).toBe(true);
    expect(
      factsOf({ payerAttachedAt: instant('2027-01-11T02:59:00.000Z') })
        .hadPayerOnDueDay,
    ).toBe(true);
    expect(
      factsOf({ payerAttachedAt: instant('2027-01-11T03:00:00.000Z') })
        .hadPayerOnDueDay,
    ).toBe(false);
    expect(factsOf({ hasPayer: false }).hadPayerOnDueDay).toBe(false);
  });

  it('has no charge day and no reopen day without them', () => {
    expect(factsOf({})).toMatchObject({
      firstChargeOn: null,
      reopenedOn: null,
    });
  });
});
