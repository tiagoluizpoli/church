import { calendarDaysBetween } from '@lunalabs/time';
import type { DueTrialNoticeInput } from './trial-notice.types';

/**
 * The Trial-ending notice due today, by the days before the last day it warns
 * of, or null (spec #1550, section 8). Only the one for the days left goes: a
 * notice whose day passed unsent never goes late, and each goes once.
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
