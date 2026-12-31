import {
  type CalendarDay,
  isCalendarDay,
  parseCalendarDay,
} from '@lunalabs/time';

const MONTH = /^\d{4}-\d{2}$/;

/** A command's `--month`, `yyyy-MM` as typed, as the month's 1st. */
export function billMonthOf(month: string): CalendarDay {
  const firstDay = `${month}-01`;
  if (!MONTH.test(month) || !isCalendarDay({ value: firstDay })) {
    throw new Error(`--month must be yyyy-MM, not "${month}".`);
  }
  return parseCalendarDay({ value: firstDay });
}
