import type { CalendarDay, Instant } from '@lunalabs/time';

/** One Courtesy period as stored (spec #1554, section 4). */
export interface CourtesyPeriod {
  id: string;
  startedAt: Instant;
  /** The last day in force, in the Church's time zone; null is open-ended. */
  until: CalendarDay | null;
  /** When its ending notice went out; null before it. */
  endingNoticeSentAt: Instant | null;
}

export interface CourtesyInForceAtInput {
  periods: readonly CourtesyPeriod[];
  at: Instant;
  timeZone: string;
}

export interface GetsBillInput {
  periods: readonly CourtesyPeriod[];
  /** The month's 1st, in the Church's time zone. */
  month: CalendarDay;
  timeZone: string;
}

export interface FreeUntilInput {
  periods: readonly CourtesyPeriod[];
  at: Instant;
  timeZone: string;
  /** The Module's Trial; null for one never turned on. */
  trial: { lastDay: CalendarDay } | null;
}

/** Until when a Module costs nothing; `lastDay` is null while open-ended. */
export interface FreeUntil {
  lastDay: CalendarDay | null;
}

export interface CourtesyDayInput {
  day: CalendarDay;
}

export interface EarliestCourtesyEndInput {
  /** The day of the change. */
  day: CalendarDay;
  /** The period's start: the running one's, or the change's own instant for a new one. */
  startedAt: Instant;
  timeZone: string;
}

export interface TrialUsedByCourtesyInput {
  /** The turn-on. */
  at: Instant;
  timeZone: string;
}

/** A used Trial's days: its last day is the day before it costs money. */
export interface TrialUsedByCourtesy {
  lastDay: CalendarDay;
  chargeableFrom: CalendarDay;
}
