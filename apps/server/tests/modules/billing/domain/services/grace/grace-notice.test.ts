import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { GraceDates } from '@/modules/billing/domain/services/grace/grace-dates.types';
import { dueGraceStageOf } from '@/modules/billing/domain/services/grace/grace-notice';
import type { SentGraceDays } from '@/modules/billing/domain/services/grace/grace-notice.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });

// Due Tue 10/11, overdue Fri 13/11, 15 Grace days: locked from 28/11.
const DATES: GraceDates = {
  firstNoticeOn: day('2026-11-13'),
  reminderOn: day('2026-11-20'),
  lastNoticeOn: day('2026-11-25'),
  lockOn: day('2026-11-28'),
};
const dueOn = (
  today: string,
  sent: Partial<Record<keyof SentGraceDays, string>> = {},
  dates: GraceDates = DATES,
) =>
  dueGraceStageOf({
    dates,
    today: day(today),
    sent: {
      firstNoticeOn: sent.firstNoticeOn ? day(sent.firstNoticeOn) : null,
      reminderOn: sent.reminderOn ? day(sent.reminderOn) : null,
      lastNoticeOn: sent.lastNoticeOn ? day(sent.lastNoticeOn) : null,
    },
  });

describe('the Grace Period notice due today', () => {
  it('is none before the Bill is overdue', () => {
    expect(dueOn('2026-11-12')).toBeNull();
  });

  it('sends each notice on its day, once', () => {
    expect(dueOn('2026-11-13')).toBe('first');
    expect(dueOn('2026-11-14', { firstNoticeOn: '2026-11-13' })).toBeNull();
    expect(dueOn('2026-11-20', { firstNoticeOn: '2026-11-13' })).toBe(
      'reminder',
    );
    const both = { firstNoticeOn: '2026-11-13', reminderOn: '2026-11-20' };
    expect(dueOn('2026-11-24', both)).toBeNull();
    expect(dueOn('2026-11-25', both)).toBe('last');
    expect(
      dueOn('2026-11-26', { ...both, lastNoticeOn: '2026-11-25' }),
    ).toBeNull();
  });

  it('after an outage sends only the latest one due', () => {
    expect(dueOn('2026-11-21')).toBe('reminder');
    expect(dueOn('2026-11-26')).toBe('last');
    expect(dueOn('2026-11-26', { firstNoticeOn: '2026-11-13' })).toBe('last');
  });

  it('never sends a second notice about the Bill on a day one already went', () => {
    // An outage left the first notice for the reminder's own day.
    expect(dueOn('2026-11-20', { firstNoticeOn: '2026-11-20' })).toBeNull();
  });

  it('never sends one on or after the Lock date', () => {
    expect(dueOn('2026-11-28')).toBeNull();
    expect(dueOn('2026-12-02', { firstNoticeOn: '2026-11-13' })).toBeNull();
  });

  it('skips the reminder when it would not fall before the last notice', () => {
    const short = { ...DATES, reminderOn: null };
    expect(
      dueOn('2026-11-20', { firstNoticeOn: '2026-11-13' }, short),
    ).toBeNull();
    expect(dueOn('2026-11-25', { firstNoticeOn: '2026-11-13' }, short)).toBe(
      'last',
    );
  });

  it('sends nothing more once the last notice went, the reminder unsent too', () => {
    expect(
      dueOn('2026-11-27', {
        firstNoticeOn: '2026-11-13',
        lastNoticeOn: '2026-11-25',
      }),
    ).toBeNull();
  });
});
