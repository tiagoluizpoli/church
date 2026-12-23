import {
  addCalendarDays,
  type CalendarDay,
  weekdayIndex,
} from '@lunalabs/time';
import type {
  AddBusinessDaysInput,
  BusinessDayInput,
} from './business-days.types';

/**
 * Business days, Monday to Friday, with no holiday list (owner decision O1,
 * #1806): Pix Automático's "two business days before the due day" (spec
 * #1551 section 8) and B4's dates. Calendar days only: no time zone inside.
 */

const SATURDAY = 6;
const SUNDAY = 0;

/** Monday to Friday. */
export function isBusinessDay({ day }: BusinessDayInput): boolean {
  const weekday = weekdayIndex({ day });
  return weekday !== SATURDAY && weekday !== SUNDAY;
}

/** The day itself on a weekday; a Saturday or a Sunday moves to the next Monday. */
export function businessDayOnOrAfter({ day }: BusinessDayInput): CalendarDay {
  let current = day;
  while (!isBusinessDay({ day: current })) {
    current = addCalendarDays({ day: current, days: 1 });
  }
  return current;
}

/**
 * The day `count` business days after `day`, or before it for a negative
 * count; 0 answers `day` itself, even on a weekend. From a weekend day, 1 is
 * the next Monday and -1 the Friday before.
 */
export function addBusinessDays({
  day,
  count,
}: AddBusinessDaysInput): CalendarDay {
  if (!Number.isInteger(count)) {
    throw new RangeError(
      `A business-day count is a whole number, not ${count}.`,
    );
  }
  const step = count < 0 ? -1 : 1;
  let left = Math.abs(count);
  let current = day;
  while (left > 0) {
    current = addCalendarDays({ day: current, days: step });
    if (isBusinessDay({ day: current })) left -= 1;
  }
  return current;
}
