import type { CalendarDay } from '@lunalabs/time';

export interface BillDueDayInput {
  /** The month the Bill covers: its 1st. */
  month: CalendarDay;
  /** The day it was issued, in the Church's time zone. */
  issuedOn: CalendarDay;
}
