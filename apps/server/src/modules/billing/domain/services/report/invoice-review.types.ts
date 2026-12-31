import type { CalendarDay, Instant } from '@lunalabs/time';
import type { InvoiceRowState } from '@/modules/billing/domain/services/invoice/invoice-answer.types';
import type { AskedBill } from '@/modules/billing/domain/services/invoice/operator-invoice-refusal.types';

/** A Bill's invoice (its live row, else its newest) as the Review reads it. */
export interface ReviewedInvoice
  extends Pick<AskedBill, 'status' | 'forgivenReason'>,
    Pick<InvoiceRowState, 'state' | 'cancelRequestedAt' | 'cancelDeniedAt'> {
  /** The Bill's month: its 1st. */
  month: CalendarDay;
  createdAt: Instant;
}

/** An invoice the Platform Operator has to look at. */
export type InvoiceReviewLine = InvoiceToFix | InvoiceStillValid;

export interface InvoiceToFix {
  kind: 'refused' | 'late';
  month: CalendarDay;
  createdAt: Instant;
}

/** Valid on a Bill that isn't paid, or valid because its cancellation was denied. */
export interface InvoiceStillValid
  extends Pick<AskedBill, 'status' | 'forgivenReason'> {
  kind: 'valid';
  month: CalendarDay;
  cancellation: 'none' | 'asked' | 'denied';
}

export interface InvoiceReviewLineOfInput {
  invoice: ReviewedInvoice;
  at: Instant;
}
