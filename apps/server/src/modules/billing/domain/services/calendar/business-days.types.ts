import type { CalendarDay } from '@lunalabs/time';

export interface BusinessDayInput {
  day: CalendarDay;
}

export interface AddBusinessDaysInput {
  day: CalendarDay;
  /** Any integer: a negative count goes back; 0 answers `day` itself. */
  count: number;
}
