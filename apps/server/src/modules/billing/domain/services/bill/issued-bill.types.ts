import type { CalendarDay, Instant } from '@lunalabs/time';
import type { MemberRange } from '../pricing/member-range.types';
import type { NextBill, NextBillLine } from './next-bill.types';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';

/**
 * A new Bill owes its total, nothing at all (R$ 0), or is forgiven because it
 * is below the provider's minimum (N1).
 */
export type IssuedBillStatus = 'unpaid' | 'nothing-to-pay' | 'forgiven';

/** Why a Bill is forgiven when it is issued; B6's Waiver adds its own. */
export type IssuedBillForgivenReason = 'below_minimum';

/** A line with the days it covers, both included. */
export interface IssuedBillLine extends NextBillLine {
  firstDay: CalendarDay;
  lastDay: CalendarDay;
}

/** A Bill as it is stored when it is issued (spec #1551, section 3). */
export interface IssuedBill {
  /** The month it covers: its 1st, in the Church's time zone. */
  month: CalendarDay;
  issuedAt: Instant;
  dueOn: CalendarDay;
  memberCount: number;
  memberRange: MemberRange;
  lines: IssuedBillLine[];
  totalCentavos: number;
  churchName: string;
  /** The Billing Profile as it stood at issue; null with none saved. */
  payer: BillingProfile | null;
  status: IssuedBillStatus;
  /** Set only on a forgiven Bill. */
  forgivenReason?: IssuedBillForgivenReason;
}

export interface IssuedBillOfInput {
  /** The calculation as of the month's first instant minus one. */
  bill: NextBill;
  issuedAt: Instant;
  timeZone: string;
  /** Whether a paid Module was on then, in its Trial or with a turn-off waiting. */
  hasPaidModuleOn: boolean;
  churchName: string;
  payer: BillingProfile | null;
  /** The provider's smallest charge: a Bill below it is forgiven. */
  minimumChargeCents: number;
}

export interface LineDaysOfInput {
  line: NextBillLine;
  month: CalendarDay;
}

export interface LineDays {
  firstDay: CalendarDay;
  lastDay: CalendarDay;
}
