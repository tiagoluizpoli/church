import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillStatus } from '../payment/charge-payment.types';

/**
 * What the overdue rule reads of one Bill, already loaded, every day in its
 * Church's time zone: a report can load many Churches in a few queries and
 * run the rule in memory (#1554).
 */
export interface OverdueBillFacts {
  status: BillStatus;
  /** False once its Church was deleted: the Bill stays for our books only. */
  hasChurch: boolean;
  dueOn: CalendarDay;
  /**
   * Whether the Bill had a payer by the end of its due day: issued with one, or
   * given one by then. One given later doesn't move the start: saving a payer
   * never makes an overdue Bill on time.
   */
  hadPayerOnDueDay: boolean;
  /** The day its first charge was created; null with none yet. */
  firstChargeOn: CalendarDay | null;
  /** The day we learnt the whole refund or lost chargeback; null if never reopened. */
  reopenedOn: CalendarDay | null;
  /** The day billing last came back on (#1912); null if it never was off. */
  billingBackOn: CalendarDay | null;
}

export interface GraceTimelineStartInput {
  bill: OverdueBillFacts;
}

/** The day an unpaid Bill's Grace Period counts from. */
export interface GraceTimelineStart {
  startsOn: CalendarDay;
  /** Started by the reopen: then there is no clearing window. */
  isReopened: boolean;
}

export interface OverdueFromInput {
  start: GraceTimelineStart;
}

export interface IsOverdueInput {
  bill: OverdueBillFacts;
  /** Today in the Church's time zone. */
  today: CalendarDay;
}

/** An unpaid Bill of a Church as stored: its instants not yet the Church's days. */
export interface StoredUnpaidBill {
  dueOn: CalendarDay;
  hasPayer: boolean;
  /** When a payer was given to it after issue; null when issued with one, or with none. */
  payerAttachedAt: Instant | null;
  firstChargeAt: Instant | null;
  /** When we learnt the refund or lost chargeback that last reopened it. */
  backToUnpaidAt: Instant | null;
}

export interface UnpaidBillFactsOfInput {
  bill: StoredUnpaidBill;
  /** The Church's: every instant is read as its day there. */
  timeZone: string;
  /** When billing last came back on, from `parseBillingSwitch`; null if never off. */
  backOnAt: Instant | null;
}
