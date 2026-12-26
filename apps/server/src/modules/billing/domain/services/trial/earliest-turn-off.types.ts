import type { CalendarDay, Instant } from '@lunalabs/time';

export interface EarliestTurnOffOfInput {
  /** The day the Module costs money from. */
  chargeableFrom: CalendarDay;
  /** When the turn-off was asked for. */
  at: Instant;
  timeZone: string;
}
