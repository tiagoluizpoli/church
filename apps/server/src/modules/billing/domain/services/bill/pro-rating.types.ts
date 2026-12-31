import type { CalendarDay } from '@lunalabs/time';

export interface ProRateInput {
  /** Per month, in whole reais. */
  priceReais: number;
  /** The day it costs money from: it is charged too. */
  from: CalendarDay;
  /** The last day charged, in `from`'s month; absent, the month's last day. */
  through?: CalendarDay;
}

export interface ProRated {
  /** From `from` to `through` or the month's last day, both included. */
  days: number;
  amountCentavos: number;
}
