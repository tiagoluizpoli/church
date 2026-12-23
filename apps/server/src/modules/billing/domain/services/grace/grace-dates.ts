import {
  addCalendarDays,
  type CalendarDay,
  type CalendarDayComparisonInput,
  compareCalendarDays,
} from '@lunalabs/time';
import type { GraceDates, GraceDatesInput } from './grace-dates.types';
import { overdueFromOf } from './overdue';

/** The last notice goes at least this many days before the Lock (O2). */
export const LAST_NOTICE_DAYS_BEFORE_LOCK = 3;

/** The reminder goes this many days after the timeline start. */
export const REMINDER_DAYS = 7;

function laterOf({ left, right }: CalendarDayComparisonInput): CalendarDay {
  return compareCalendarDays({ left, right }) > 0 ? left : right;
}

/**
 * The Grace Period's dates, D the timeline start and G the Grace Period
 * (spec #1552, section 6). The Lock is D+G, never earlier than a Lock date a
 * sent last notice named, and never earlier than 3 days after the last
 * notice: one not sent by its day goes today at the earliest (O2).
 */
export function graceDatesOf({
  start,
  graceDays,
  today,
  sent,
}: GraceDatesInput): GraceDates {
  const { startsOn } = start;
  const graceEnd = addCalendarDays({ day: startsOn, days: graceDays });
  const planned = sent.namedLockOn
    ? laterOf({ left: graceEnd, right: sent.namedLockOn })
    : graceEnd;
  const lastNoticeOn =
    sent.lastNoticeOn ??
    laterOf({
      left: addCalendarDays({
        day: planned,
        days: -LAST_NOTICE_DAYS_BEFORE_LOCK,
      }),
      right: today,
    });
  const lockOn = laterOf({
    left: planned,
    right: addCalendarDays({
      day: lastNoticeOn,
      days: LAST_NOTICE_DAYS_BEFORE_LOCK,
    }),
  });
  const reminder = addCalendarDays({ day: startsOn, days: REMINDER_DAYS });
  const reminderOn =
    compareCalendarDays({ left: reminder, right: lastNoticeOn }) < 0
      ? reminder
      : null;
  return {
    firstNoticeOn: overdueFromOf({ start }),
    reminderOn,
    lastNoticeOn,
    lockOn,
  };
}
