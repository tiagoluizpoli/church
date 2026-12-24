import type { Instant } from '@lunalabs/time';
import type { StoredServiceInvoiceState } from './service-invoice-standing.types';

/** What a waiting "Payment confirmed" needs to know of its Bill's invoice. */
export interface AwaitedInvoice {
  state: StoredServiceInvoiceState;
  /** When its cancellation was asked for; null when it never was. */
  cancelRequestedAt: Instant | null;
  /** When the city denied that cancellation, so the invoice stays valid. */
  cancelDeniedAt: Instant | null;
}

export interface IsInvoiceReadyInput {
  /** The Bill's live row, else its newest; null with none. */
  invoice: AwaitedInvoice | null;
}

export interface PaymentConfirmedStepInput extends IsInvoiceReadyInput {
  /** When we learnt of the payment. */
  waitsSince: Instant;
  /** Invoices are on and the Bill qualifies: the job will make its row. */
  willBeIssued: boolean;
  /** The PDF link was read, or no email needs it. */
  hasLink: boolean;
  at: Instant;
}

/**
 * Wait; or send now: with the invoice, saying it will appear on Faturamento,
 * or without a word about one, since none is coming.
 */
export type PaymentConfirmedStep = 'wait' | 'ready' | 'later' | 'no-invoice';
