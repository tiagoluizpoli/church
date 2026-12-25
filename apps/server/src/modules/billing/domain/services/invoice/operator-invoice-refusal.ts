import { isLiveRow } from './invoice-answer';
import type {
  CancelRefusalOfInput,
  IssueRefusalOfInput,
  OperatorInvoiceRefusal,
} from './operator-invoice-refusal.types';

/**
 * Why `issue-invoice` adds no row, or null when it may (spec #1553, section
 * 10): a paid Bill above R$ 0 with no live invoice. The last two are Bills the
 * job could never send for.
 */
export function issueRefusalOf({
  bill,
  invoice,
  tries,
  configured,
}: IssueRefusalOfInput): OperatorInvoiceRefusal | null {
  const { status, forgivenReason, totalCentavos, hasPayer } = bill;
  if (status !== 'paid') return { kind: 'not-paid', status, forgivenReason };
  if (totalCentavos <= 0) {
    return { kind: 'not-paid', status: 'nothing-to-pay', forgivenReason };
  }
  if (invoice && isLiveRow(invoice)) {
    return { kind: 'live', state: invoice.state };
  }
  const foreign = tries.find(({ provider }) => provider !== configured);
  if (foreign) {
    const { provider: invoiceProvider } = foreign;
    return { kind: 'other-provider', invoiceProvider, configured };
  }
  return hasPayer ? null : { kind: 'no-payer' };
}

/**
 * Why `cancel-invoice` asks for nothing, or null when it may: an authorised
 * invoice, asked once. Whether its Bill is paid makes no difference.
 */
export function cancelRefusalOf({
  invoice,
  configured,
}: CancelRefusalOfInput): OperatorInvoiceRefusal | null {
  if (!invoice) return { kind: 'no-invoice' };
  const { state, provider, cancelRequestedAt, cancelDeniedAt } = invoice;
  if (state !== 'authorised') return { kind: 'not-authorised', state };
  if (cancelDeniedAt) return { kind: 'cancellation-denied' };
  if (cancelRequestedAt) {
    return { kind: 'cancellation-asked', at: cancelRequestedAt };
  }
  if (provider !== configured) {
    return { kind: 'other-provider', invoiceProvider: provider, configured };
  }
  return null;
}
