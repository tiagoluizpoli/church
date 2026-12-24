import { serviceInvoiceStandingOf } from '../invoice/service-invoice-standing';
import type {
  InvoiceReviewLine,
  InvoiceReviewLineOfInput,
} from './invoice-review.types';

/**
 * The `billing-status` Review of one invoice (spec #1553, section 10), or null
 * when nobody has to look at it. A denied cancellation stays listed for good.
 */
export function invoiceReviewLineOf({
  invoice,
  at,
}: InvoiceReviewLineOfInput): InvoiceReviewLine | null {
  const { month, status, forgivenReason, state, createdAt } = invoice;
  const { cancelRequestedAt, cancelDeniedAt } = invoice;
  const isBillPaid = status === 'paid';
  if (state === 'authorised') {
    if (isBillPaid && !cancelDeniedAt) return null;
    const cancellation = cancelDeniedAt
      ? 'denied'
      : cancelRequestedAt
        ? 'asked'
        : 'none';
    return { kind: 'valid', month, status, forgivenReason, cancellation };
  }
  // The rule Faturamento shows the Church, so both call the same ones late.
  const standing = serviceInvoiceStandingOf({
    invoice,
    isBillPaid,
    willBeIssued: false,
    at,
  });
  if (standing !== 'late') return null;
  return { kind: state === 'refused' ? 'refused' : 'late', month, createdAt };
}
