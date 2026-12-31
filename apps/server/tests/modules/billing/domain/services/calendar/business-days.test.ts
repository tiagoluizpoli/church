import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  businessDayOnOrAfter,
  isBusinessDay,
} from '@/modules/billing/domain/services/calendar/business-days';

const day = (value: string): CalendarDay => parseCalendarDay({ value });

// February 2027: Wednesday the 10th, Friday the 12th, the weekend of the 13th
// and 14th, Monday the 15th.
const WEDNESDAY = day('2027-02-10');
const THURSDAY = day('2027-02-11');
const FRIDAY = day('2027-02-12');
const SATURDAY = day('2027-02-13');
const SUNDAY = day('2027-02-14');
const MONDAY = day('2027-02-15');
const TUESDAY = day('2027-02-16');

describe('a business day', () => {
  it('is Monday to Friday', () => {
    const week = [MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY];
    const answers = week.map((weekday) => isBusinessDay({ day: weekday }));

    expect(answers).toEqual([true, true, true, true, true]);
  });

  it('is never a Saturday or a Sunday', () => {
    expect(isBusinessDay({ day: SATURDAY })).toBe(false);
    expect(isBusinessDay({ day: SUNDAY })).toBe(false);
  });
});

describe('the business day on or after a day', () => {
  it('is the day itself on a weekday', () => {
    expect(businessDayOnOrAfter({ day: WEDNESDAY })).toBe('2027-02-10');
  });

  it('moves a Saturday and a Sunday to the next Monday', () => {
    expect(businessDayOnOrAfter({ day: SATURDAY })).toBe('2027-02-15');
    expect(businessDayOnOrAfter({ day: SUNDAY })).toBe('2027-02-15');
  });

  it('moves a weekend across a month end: Saturday 27/02 to Monday 01/03', () => {
    expect(businessDayOnOrAfter({ day: day('2027-02-27') })).toBe('2027-03-01');
  });
});

describe('adding business days', () => {
  it('answers the day itself for 0, on a weekday and on a weekend', () => {
    expect(addBusinessDays({ day: WEDNESDAY, count: 0 })).toBe('2027-02-10');
    expect(addBusinessDays({ day: SATURDAY, count: 0 })).toBe('2027-02-13');
  });

  it('gives Friday 12/02 for Wednesday 10/02 plus 2 (#1806)', () => {
    expect(addBusinessDays({ day: WEDNESDAY, count: 2 })).toBe('2027-02-12');
  });

  it('skips the weekend going forward: Friday plus 1 is Monday, Thursday plus 3 is Tuesday', () => {
    expect(addBusinessDays({ day: FRIDAY, count: 1 })).toBe('2027-02-15');
    expect(addBusinessDays({ day: THURSDAY, count: 3 })).toBe('2027-02-16');
  });

  it('skips the weekend going back: Monday minus 1 is Friday, Tuesday minus 3 is Thursday', () => {
    expect(addBusinessDays({ day: MONDAY, count: -1 })).toBe('2027-02-12');
    expect(addBusinessDays({ day: TUESDAY, count: -3 })).toBe('2027-02-11');
  });

  it('gives Monday 08/02 for two business days before a due day on Wednesday 10/02', () => {
    expect(addBusinessDays({ day: WEDNESDAY, count: -2 })).toBe('2027-02-08');
  });

  it('counts from a Saturday: plus 1 is Monday, plus 2 Tuesday, minus 1 Friday', () => {
    expect(addBusinessDays({ day: SATURDAY, count: 1 })).toBe('2027-02-15');
    expect(addBusinessDays({ day: SATURDAY, count: 2 })).toBe('2027-02-16');
    expect(addBusinessDays({ day: SATURDAY, count: -1 })).toBe('2027-02-12');
  });

  it('counts from a Sunday: plus 1 is Monday, minus 1 Friday, minus 2 Thursday', () => {
    expect(addBusinessDays({ day: SUNDAY, count: 1 })).toBe('2027-02-15');
    expect(addBusinessDays({ day: SUNDAY, count: -1 })).toBe('2027-02-12');
    expect(addBusinessDays({ day: SUNDAY, count: -2 })).toBe('2027-02-11');
  });

  it('crosses a month end both ways: Friday 26/02 and Tuesday 02/03', () => {
    expect(addBusinessDays({ day: day('2027-02-26'), count: 1 })).toBe(
      '2027-03-01',
    );
    expect(addBusinessDays({ day: day('2027-03-02'), count: -2 })).toBe(
      '2027-02-26',
    );
  });

  it('crosses a year end both ways: Thursday 31/12/2026 and Tuesday 05/01/2027', () => {
    expect(addBusinessDays({ day: day('2026-12-31'), count: 2 })).toBe(
      '2027-01-04',
    );
    expect(addBusinessDays({ day: day('2027-01-05'), count: -3 })).toBe(
      '2026-12-31',
    );
  });

  it('refuses a count that is not a whole number', () => {
    expect(() => addBusinessDays({ day: WEDNESDAY, count: 1.5 })).toThrow(
      RangeError,
    );
  });
});
