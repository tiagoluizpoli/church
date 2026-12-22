import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { dueTrialNotice } from '@/modules/billing/domain/services/trial/trial-notice';

/** The Trial's last free day: it costs money from 01/12. */
const LAST_DAY = parseCalendarDay({ value: '2026-11-30' });
const NOTICE_DAYS = [7, 1];

const dueOn = (today: string, sent: number[] = []) =>
  dueTrialNotice({
    lastDay: LAST_DAY,
    today: parseCalendarDay({ value: today }),
    noticeDays: NOTICE_DAYS,
    sent,
  });

describe('the Trial-ending notice due on a day', () => {
  it.each([
    ['eight days before its last day', '2026-11-22', null],
    ['seven days before its last day', '2026-11-23', 7],
    ['two days before its last day', '2026-11-28', 7],
    ['the day before its last day', '2026-11-29', 1],
    ['its last day', '2026-11-30', 1],
    ['the day it costs money from', '2026-12-01', null],
  ])('is %s: %s', (_case, today, expected) => {
    expect(dueOn(today)).toBe(expected);
  });

  it('is none once that notice was sent', () => {
    expect(dueOn('2026-11-25', [7])).toBeNull();
    expect(dueOn('2026-11-29', [7, 1])).toBeNull();
  });

  it('is the 1-day notice after the 7-day one, and never the 7-day one late', () => {
    expect(dueOn('2026-11-29', [7])).toBe(1);
    // The job missed the 7-day window: only the notice for the days left goes.
    expect(dueOn('2026-11-29')).toBe(1);
    expect(dueOn('2026-11-30', [1])).toBeNull();
  });

  it('follows the configured days in any order', () => {
    expect(
      dueTrialNotice({
        lastDay: LAST_DAY,
        today: parseCalendarDay({ value: '2026-11-27' }),
        noticeDays: [1, 3, 10],
        sent: [10],
      }),
    ).toBe(3);
  });
});
