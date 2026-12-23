import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { graceDatesOf } from '@/modules/billing/domain/services/grace/grace-dates';
import type { SentGraceNotices } from '@/modules/billing/domain/services/grace/grace-dates.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });
const NOTHING_SENT: SentGraceNotices = {
  lastNoticeOn: null,
  namedLockOn: null,
};

const datesFrom = (
  startsOn: string,
  {
    isReopened = false,
    graceDays = 15,
    today = startsOn,
    sent = NOTHING_SENT,
  }: {
    isReopened?: boolean;
    graceDays?: number;
    today?: string;
    sent?: SentGraceNotices;
  } = {},
) =>
  graceDatesOf({
    start: { startsOn: day(startsOn), isReopened },
    graceDays,
    today: day(today),
    sent,
  });

describe('the Grace Period dates', () => {
  it('due Sun 10/01: notice Thu 14/01, reminder Sun 17/01, last notice Fri 22/01, Lock Mon 25/01', () => {
    expect(datesFrom('2027-01-10')).toEqual({
      firstNoticeOn: '2027-01-14',
      reminderOn: '2027-01-17',
      lastNoticeOn: '2027-01-22',
      lockOn: '2027-01-25',
    });
  });

  it('due Wed 10/02: Sat 13/02, Wed 17/02, Mon 22/02, Thu 25/02', () => {
    expect(datesFrom('2027-02-10')).toEqual({
      firstNoticeOn: '2027-02-13',
      reminderOn: '2027-02-17',
      lastNoticeOn: '2027-02-22',
      lockOn: '2027-02-25',
    });
  });

  it('due Sat 10/04: Thu 15/04, Sat 17/04, Thu 22/04, Sun 25/04 with no shift for Sundays', () => {
    expect(datesFrom('2027-04-10')).toEqual({
      firstNoticeOn: '2027-04-15',
      reminderOn: '2027-04-17',
      lastNoticeOn: '2027-04-22',
      lockOn: '2027-04-25',
    });
  });

  it('a late Bill due Wed 24/03: Sat 27/03, Wed 31/03, Mon 05/04, Thu 08/04', () => {
    expect(datesFrom('2027-03-24')).toEqual({
      firstNoticeOn: '2027-03-27',
      reminderOn: '2027-03-31',
      lastNoticeOn: '2027-04-05',
      lockOn: '2027-04-08',
    });
  });

  it('a refund learnt late, Fri 05/03: overdue at once, Fri 12/03, Wed 17/03, Sat 20/03', () => {
    expect(datesFrom('2027-03-05', { isReopened: true })).toEqual({
      firstNoticeOn: '2027-03-05',
      reminderOn: '2027-03-12',
      lastNoticeOn: '2027-03-17',
      lockOn: '2027-03-20',
    });
  });

  it('no charge because of us, from Sat 16/01: Thu 21/01, Sat 23/01, Thu 28/01, Sun 31/01', () => {
    expect(datesFrom('2027-01-16')).toEqual({
      firstNoticeOn: '2027-01-21',
      reminderOn: '2027-01-23',
      lastNoticeOn: '2027-01-28',
      lockOn: '2027-01-31',
    });
  });

  it('a Grace Period of 20: last notice Wed 27/01 naming Sat 30/01', () => {
    expect(datesFrom('2027-01-10', { graceDays: 20 })).toMatchObject({
      lastNoticeOn: '2027-01-27',
      lockOn: '2027-01-30',
    });
  });

  it('never moves a named Lock date earlier when the Grace Period goes back to 15', () => {
    const sent = {
      lastNoticeOn: day('2027-01-27'),
      namedLockOn: day('2027-01-30'),
    };

    expect(
      datesFrom('2027-01-10', { graceDays: 15, today: '2027-01-28', sent }),
    ).toMatchObject({ lastNoticeOn: '2027-01-27', lockOn: '2027-01-30' });
  });

  it('applies a changed Grace Period before the last notice went out', () => {
    expect(
      datesFrom('2027-01-10', { graceDays: 15, today: '2027-01-20' }),
    ).toMatchObject({ lastNoticeOn: '2027-01-22', lockOn: '2027-01-25' });
  });

  it('never locks earlier than 3 days after the last notice went out (O2)', () => {
    const sent = {
      lastNoticeOn: day('2027-01-23'),
      namedLockOn: day('2027-01-26'),
    };

    expect(datesFrom('2027-01-10', { today: '2027-01-24', sent })).toEqual({
      firstNoticeOn: '2027-01-14',
      reminderOn: '2027-01-17',
      lastNoticeOn: '2027-01-23',
      lockOn: '2027-01-26',
    });
  });

  it('moves a last notice not sent by its day to today, and the Lock 3 days after it', () => {
    expect(datesFrom('2027-01-10', { today: '2027-01-23' })).toMatchObject({
      lastNoticeOn: '2027-01-23',
      lockOn: '2027-01-26',
    });
  });

  it('drops the reminder when it would not fall before the last notice', () => {
    const sent = {
      lastNoticeOn: day('2027-01-17'),
      namedLockOn: day('2027-01-25'),
    };

    expect(
      datesFrom('2027-01-10', { today: '2027-01-17', sent }),
    ).toMatchObject({
      reminderOn: null,
    });
  });
});
