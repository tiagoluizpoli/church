import {
  addCalendarDays,
  type CalendarDay,
  compareCalendarDays,
} from '@lunalabs/time';
import type { BillDueDayInput } from './bill-due-day.types';

/** Every Bill falls due on this day of the month it covers (#1305). */
export const BILL_DUE_DAY = 10;

/** The days a Bill issued after its 1st still gives, as #1305 gives everyone. */
export const LATE_BILL_DAYS = 9;

/** The 10th, or the issue day + 9 when that is later (spec #1551, section 4). */
export function billDueDayOf({
  month,
  issuedOn,
}: BillDueDayInput): CalendarDay {
  const tenth = addCalendarDays({ day: month, days: BILL_DUE_DAY - 1 });
  const late = addCalendarDays({ day: issuedOn, days: LATE_BILL_DAYS });
  return compareCalendarDays({ left: late, right: tenth }) > 0 ? late : tenth;
}
