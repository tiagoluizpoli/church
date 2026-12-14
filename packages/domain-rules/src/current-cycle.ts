import { type CalendarDay, type Instant, today } from '@lunalabs/time';

/**
 * Whether a Cycle is the current one, the same on the server and in the
 * browser: the Church's today, in its timezone, falls inside the Cycle.
 */

/** A Cycle's inclusive days, `YYYY-MM-DD`. */
export interface CycleDays {
  startDate: string;
  endDate: string;
}

export interface CycleTodayInput {
  cycle: CycleDays;
  instant: Instant;
  /** The Church timezone. */
  timeZone: string;
}

/** The Church's today while it falls inside the Cycle; null before or after it. */
export function cycleToday({
  cycle,
  instant,
  timeZone,
}: CycleTodayInput): CalendarDay | null {
  const day = today({ instant, timeZone });
  return cycle.startDate <= day && day <= cycle.endDate ? day : null;
}
