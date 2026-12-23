import type { CalendarDay } from '@lunalabs/time';
import type { ProviderChargeState } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';

/** A Bill's stored status (spec #1551 section 3). */
export type BillStatus = 'unpaid' | 'paid' | 'nothing-to-pay' | 'forgiven';

/** A row of a Bill's payment history. */
export type PaymentKind =
  | 'paid'
  | 'refunded'
  | 'partial-refund'
  | 'chargeback-requested'
  | 'chargeback-lost'
  | 'paid-twice';

/** A payment history row already stored, of any charge of the Bill. */
export interface RecordedPayment {
  chargeId: string;
  kind: PaymentKind;
  amountCentavos: number;
}

export interface ChargePaymentInput {
  billStatus: BillStatus;
  /** The charge whose state was read. */
  chargeId: string;
  /** The charge's amount. */
  amountCentavos: number;
  state: ProviderChargeState;
  /** Every payment history row of the Bill, of every charge. */
  history: RecordedPayment[];
  /** The day we learnt it: an event's day when the provider gives none. */
  learntOn: CalendarDay;
}

/** A payment history row to add. */
export interface NewPayment {
  kind: PaymentKind;
  amountCentavos: number;
  /** The day it happened at the provider, or the day we learnt it when it gives none. */
  happenedOn: CalendarDay;
}

/** What happens to the Bill, in order. */
export type BillPaymentChange = BillPaidChange | BillReopenedChange;

export interface BillPaidChange {
  kind: 'paid';
  /** The day the payer paid. */
  paidOn: CalendarDay;
}

/** A paid Bill goes back to unpaid: its money returned, or a chargeback was lost. */
export interface BillReopenedChange {
  kind: 'reopened';
}

/**
 * What the Platform Operator is told of: a Bill paid twice, or money learnt
 * on a Bill that owes nothing (forgiven or R$ 0). They refund by hand.
 */
export type PaymentAnomaly = 'paid-twice' | 'forgiven-bill-payment';

export interface ChargePayment {
  record: NewPayment[];
  changes: BillPaymentChange[];
  anomalies: PaymentAnomaly[];
}

export interface PaymentsOfChargeInput {
  history: RecordedPayment[];
  chargeId: string;
}

export interface StandsInput {
  payments: RecordedPayment[];
}

export interface HasKindInput extends StandsInput {
  kind: PaymentKind;
}

/**
 * Why a charge we never kept is not kept now, told to the Platform Operator:
 * its Bill's Church was deleted, it is another customer's, or its amount is
 * not the Bill's total (#1551 final review S1).
 */
export type ChargeAdoptionAnomaly =
  | 'church-gone'
  | 'other-customer'
  | 'other-amount';

export interface ChargeAdoptionAnomalyInput {
  /** The Bill's Church; null once it was deleted whole. */
  churchId: string | null;
  /** The customer we hold for that Church at the provider; null for none. */
  ourCustomer: string | null;
  totalCentavos: number;
  /** The provider's charge naming the Bill. */
  customer: string;
  amountCents: number;
}
