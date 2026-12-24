import { addMinutes, compareInstants } from '@lunalabs/time';
import { INVOICE_LATE_MINUTES } from './invoice-late';
import type {
  IsInvoiceReadyInput,
  PaymentConfirmedStep,
  PaymentConfirmedStepInput,
} from './payment-confirmed-step.types';

/**
 * Authorised, with no cancellation in progress: one asked for and not denied
 * may end in a new invoice, so its link is not sent.
 */
export function isInvoiceReady({ invoice }: IsInvoiceReadyInput): boolean {
  if (invoice?.state !== 'authorised') return false;
  return !invoice.cancelRequestedAt || invoice.cancelDeniedAt !== null;
}

/**
 * What a waiting "Payment confirmed" does now (spec #1553, section 8). It
 * waits for its invoice at most 24 hours after we learnt of the payment.
 */
export function paymentConfirmedStepOf({
  waitsSince,
  invoice,
  willBeIssued,
  hasLink,
  at,
}: PaymentConfirmedStepInput): PaymentConfirmedStep {
  if (!invoice && !willBeIssued) return 'no-invoice';
  if (hasLink && isInvoiceReady({ invoice })) return 'ready';
  const waitsUntil = addMinutes({
    instant: waitsSince,
    minutes: INVOICE_LATE_MINUTES,
  });
  return compareInstants({ left: at, right: waitsUntil }) >= 0
    ? 'later'
    : 'wait';
}
