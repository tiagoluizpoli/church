import type { CalendarDay, Instant } from '@lunalabs/time';
import type { MemberRange } from '../pricing/member-range.types';
import type { ChurchModule } from '@/modules/core/domain/entities/church-module';

/** A paid Module's state, as it is or as a change would leave it. */
export interface NextBillModule {
  module: string;
  isOn: boolean;
  /** The earliest a waiting turn-off applies; null with none waiting. */
  offAppliesNotBefore: Instant | null;
  /** The day it costs money from; null with no Trial. */
  chargeableFrom: CalendarDay | null;
  /**
   * When it was locked, or when a Lock still waiting was asked; null with
   * neither (spec #1552, section 8). Locked as of the calculation's instant,
   * it gets no full line, and days up to the day before the Lock only.
   */
  lockedFrom: Instant | null;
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
  /**
   * This month got no Bill because of a Courtesy: every day of it counts as
   * covered, whatever its Billed-month row says (spec #1554, section 4).
   */
  thisMonthFree?: boolean;
}

export interface NextBillLine {
  module: string;
  /** `full` for the month the Bill covers, `pro-rated` for this month's rest. */
  kind: 'full' | 'pro-rated';
  days: number;
  /** Per month, in whole reais, in effect on the issue date. */
  unitPriceReais: number;
  amountCentavos: number;
  /**
   * Only on a pro-rated line that ends before the month's last day: the day
   * before the Lock (O3). Absent, it ends on the month's last day.
   */
  throughDay?: CalendarDay;
}

/** A Module still in its Trial: no line, only when charging starts. */
export interface NextBillTrialNote {
  module: string;
  chargeableFrom: CalendarDay;
  /** The issue date of the first Bill that charges it. */
  firstBillOn: CalendarDay;
}

/**
 * A locked Module (or one whose Lock waits): no line for the month the Bill
 * covers while it stays so on the 1st (spec #1552, section 8).
 */
export interface NextBillLockedNote {
  module: string;
  locked: true;
}

export type NextBillNote = NextBillTrialNote | NextBillLockedNote;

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

export interface CentavosOfInput {
  priceReais: number;
}

export interface PriceOnInput {
  prices: readonly BillPrice[];
  module: string;
  memberRange: number;
  at: Instant;
}

export interface LockedFromOfInput {
  /** The Module's record as Core keeps it; none reads as off. */
  state: Pick<ChurchModule, 'lockedSince' | 'lockWaiting'> | undefined;
}

/**
 * Why a month gets no Bill: a Courtesy is in force at its first instant; or
 * nothing is left to bill, with no paid Module on, only locked ones, or only
 * ones that a turn-off takes before the 1st.
 */
export type NoBillReason = 'courtesy' | 'no-module' | 'locked' | 'turning-off';

export interface HasBilledModuleOnInput {
  modules: readonly Pick<NextBillModule, 'module' | 'isOn'>[];
  notes: readonly NextBillNote[];
}

export interface NoBillReasonOfInput {
  bill: Pick<NextBill, 'lines' | 'notes'>;
  modules: readonly NextBillModule[];
  /** The Modules on now that will be off by the Bill's 1st. */
  goingOff: readonly string[];
}

export interface NoBillOfInput {
  /** The 1st of the month that gets no Bill. */
  issuedOn: CalendarDay;
  memberCount: number;
}
