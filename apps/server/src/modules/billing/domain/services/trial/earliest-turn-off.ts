import {
  addCalendarMonths,
  calendarDayBounds,
  compareCalendarDays,
  type Instant,
  today,
} from '@lunalabs/time';
import type { EarliestTurnOffOfInput } from './earliest-turn-off.types';

/**
 * A turn-off applies at once during the Trial; once the Module costs money, at
 * 00:00 on the 1st of next month in the Church's time zone, the end of the
 * month already paid for (spec #1550, section 5).
 */
export function earliestTurnOffOf({
  chargeableFrom,
  at,
  timeZone,
}: EarliestTurnOffOfInput): Instant {
  const day = today({ instant: at, timeZone });
  if (compareCalendarDays({ left: day, right: chargeableFrom }) < 0) return at;
  const nextMonth = addCalendarMonths({ day, months: 1 });
  return calendarDayBounds({ day: nextMonth, timeZone }).start;
}
