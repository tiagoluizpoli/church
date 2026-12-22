import type { CalendarDay } from '@lunalabs/time';

export interface ProRateInput {
  /** Per month, in whole reais. */
  priceReais: number;
  /** The day it costs money from: it is charged too. */
  from: CalendarDay;
}

export interface ProRated {
  /** From `from` to the month's last day, both included. */
  days: number;
  amountCentavos: number;
}
