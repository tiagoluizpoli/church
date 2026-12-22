import {
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
  compareInstants,
  firstOfMonth,
  today,
} from '@lunalabs/time';
import type { FirstBillFromInput } from './first-bill.types';

/**
 * The issue date of the first Bill priced from `effectiveFrom`: a Bill keeps
 * the price in effect at 00:00 on its 1st, in the Church's time zone (spec
 * #1550, section 3).
 */
export function firstBillFrom({
  effectiveFrom,
  timeZone,
}: FirstBillFromInput): CalendarDay {
  const month = firstOfMonth({
    day: today({ instant: effectiveFrom, timeZone }),
  });
  const issuedAt = calendarDayBounds({ day: month, timeZone }).start;
  return compareInstants({ left: effectiveFrom, right: issuedAt }) <= 0
    ? month
    : addCalendarMonths({ day: month, months: 1 });
}
