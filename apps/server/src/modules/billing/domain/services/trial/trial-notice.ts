import { calendarDaysBetween } from '@lunalabs/time';
import type { DueTrialNoticeInput } from './trial-notice.types';

/**
 * The Trial-ending notice due today, by the days before the last day it warns
 * of, or null (spec #1550, section 8). Each is due from its day until the next
 * one's: one missed on its day goes on a later day until the next takes its
 * place, so the 1-day one still goes on the last day. Each goes once.
 */
export function dueTrialNotice({
  lastDay,
  today,
  noticeDays,
  sent,
}: DueTrialNoticeInput): number | null {
  const daysLeft = calendarDaysBetween({ start: today, end: lastDay });
  if (daysLeft < 0) return null;
  const due = noticeDays
    .filter((days) => days >= daysLeft)
    .reduce<number | null>(
      (smallest, days) =>
        smallest === null || days < smallest ? days : smallest,
      null,
    );
  return due === null || sent.includes(due) ? null : due;
}
