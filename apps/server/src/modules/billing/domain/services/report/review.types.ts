import type { CalendarDay } from '@lunalabs/time';
import type {
  BillStatus,
  RecordedPayment,
} from '../payment/charge-payment.types';

/** A payment history row as the Review reads it. */
export interface ReviewedPayment extends RecordedPayment {
  happenedOn: CalendarDay;
}

/** A Bill the Review looks at, with its whole payment history. */
export interface ReviewedBill {
  /** The month it covers: its 1st. */
  month: CalendarDay;
  status: BillStatus;
  forgivenReason: 'waived' | 'below_minimum' | null;
  totalCentavos: number;
  /** As they happened. */
  payments: ReviewedPayment[];
}

/** Money the Platform Operator has to look at, on one Bill. */
export type ReviewLine = ReviewRefundDue | ReviewPartialRefund;

/** Money to refund by hand. */
export interface ReviewRefundDue {
  kind: 'paid-twice' | 'paid-after-waiver';
  month: CalendarDay;
  amountCentavos: number;
}

export interface ReviewPartialRefund {
  kind: 'partial-refund';
  month: CalendarDay;
  amountCentavos: number;
  refundedOn: CalendarDay;
}

export interface ReviewLinesOfInput {
  bill: ReviewedBill;
  /** Today in the Church's time zone. */
  today: CalendarDay;
}

export interface StandingCentavosInput {
  payments: ReviewedPayment[];
}
