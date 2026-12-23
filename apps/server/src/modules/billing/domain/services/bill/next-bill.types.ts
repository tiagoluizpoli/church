import type { CalendarDay, Instant } from '@lunalabs/time';
import type { MemberRange } from '../pricing/member-range.types';

/** A paid Module's state, as it is or as a change would leave it. */
export interface NextBillModule {
  module: string;
  isOn: boolean;
  /** The earliest a waiting turn-off applies; null with none waiting. */
  offAppliesNotBefore: Instant | null;
  /** The day it costs money from; null with no Trial. */
  chargeableFrom: CalendarDay | null;
}

/** One Price Table row. */
export interface BillPrice {
  module: string;
  /** The Member Range's position, from 1. */
  memberRange: number;
  priceReais: number;
  effectiveFrom: Instant;
}

/** The days of this month a line of this month's Bill covers, both included. */
export interface CoveredDays {
  module: string;
  firstDay: CalendarDay;
  lastDay: CalendarDay;
}

/** This month's Billed-month row: its Bill's lines, none when it had no Bill. */
export interface BilledThisMonth {
  lines: readonly CoveredDays[];
}

export interface NextBillOfInput {
  at: Instant;
  timeZone: string;
  /** This month's highest count so far, or a live count before the first. */
  memberCount: number;
  modules: readonly NextBillModule[];
  /** The Price Table rows of these Modules, by effective-from, then by id. */
  prices: readonly BillPrice[];
  /**
   * This month's Billed-month row; null without one, and then no day of this
   * month counts as covered (B2's calculation, spec #1551 section 4).
   */
  billedThisMonth: BilledThisMonth | null;
}

export interface NextBillLine {
  module: string;
  /** `full` for the month the Bill covers, `pro-rated` for this month's rest. */
  kind: 'full' | 'pro-rated';
  days: number;
  /** Per month, in whole reais, in effect on the issue date. */
  unitPriceReais: number;
  amountCentavos: number;
}

/** A Module still in its Trial: no line, only when charging starts. */
export interface NextBillNote {
  module: string;
  chargeableFrom: CalendarDay;
  /** The issue date of the first Bill that charges it. */
  firstBillOn: CalendarDay;
}

export interface NextBill {
  /** The 1st of the month it covers, in the Church's time zone. */
  issuedOn: CalendarDay;
  dueOn: CalendarDay;
  memberCount: number;
  memberRange: MemberRange;
  lines: NextBillLine[];
  notes: NextBillNote[];
  totalCentavos: number;
}

export interface FirstBillOnInput {
  /** The day the Module costs money from. */
  chargeableFrom: CalendarDay;
}

export interface UncoveredFromInput {
  module: string;
  thisMonth: CalendarDay;
  chargeableFrom: CalendarDay;
  billedThisMonth: BilledThisMonth | null;
}

export interface PriceOnInput {
  prices: readonly BillPrice[];
  module: string;
  memberRange: number;
  at: Instant;
}
