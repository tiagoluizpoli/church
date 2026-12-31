import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { billDueDayOf } from '@/modules/billing/domain/services/bill/bill-due-day';

const day = (value: string): CalendarDay => parseCalendarDay({ value });
const APRIL = day('2027-04-01');

describe('a Bill’s due day', () => {
  it('is the 10th for a Bill issued on its 1st', () => {
    expect(billDueDayOf({ month: APRIL, issuedOn: APRIL })).toBe('2027-04-10');
  });

  it('is nine days after a late issue that passes the 10th: 11/04 for 2/04', () => {
    const issuedOn = day('2027-04-02');

    expect(billDueDayOf({ month: APRIL, issuedOn })).toBe('2027-04-11');
  });

  it('may fall in the next month', () => {
    const issuedOn = day('2027-04-25');

    expect(billDueDayOf({ month: APRIL, issuedOn })).toBe('2027-05-04');
  });
});
