import type { CalendarDay, Instant } from '@lunalabs/time';

export interface TrialDaysOfInput {
  startedAt: Instant;
  timeZone: string;
  /** The start day and the days after it: `billing.trialDays`. */
  trialDays: number;
}

/** A Trial's days in the Church's time zone. */
export interface TrialDays {
  lastDay: CalendarDay;
  /** The day the Module costs money from. */
  chargeableFrom: CalendarDay;
}

export interface ChargeableFromOnTurnOnInput {
  trial: TrialDays;
  /** The turn-on's instant. */
  at: Instant;
  timeZone: string;
}
