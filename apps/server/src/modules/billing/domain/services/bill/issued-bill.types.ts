import type { CalendarDay, Instant } from '@lunalabs/time';
import type { MemberRange } from '../pricing/member-range.types';
import type { NextBill, NextBillLine } from './next-bill.types';
import type { BillingProfile } from '@/modules/billing/domain/billing-profile';

/** A new Bill owes its total, or nothing at all (R$ 0). */
export type IssuedBillStatus = 'unpaid' | 'nothing-to-pay';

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
}

export interface LineDaysOfInput {
  line: NextBillLine;
  month: CalendarDay;
}

export interface LineDays {
  firstDay: CalendarDay;
  lastDay: CalendarDay;
}
