import { compareInstants } from '@lunalabs/time';
import type {
  AdoptedInvoiceInput,
  InvoiceRowState,
  RowAfterAnswerInput,
  ServiceInvoiceState,
} from './invoice-answer.types';
import type {
  ProviderInvoice,
  ProviderInvoiceState,
} from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';

const OUR_STATE: Record<ProviderInvoiceState, ServiceInvoiceState> = {
  issuing: 'sent',
  authorised: 'authorised',
  cancelling: 'authorised',
  'cancel-denied': 'authorised',
  refused: 'refused',
  cancelled: 'cancelled',
};

/** Being issued or valid: a Bill may have only one such. */
export function isLiveAtProvider({
  state,
}: Pick<ProviderInvoice, 'state'>): boolean {
  return state !== 'refused' && state !== 'cancelled';
}

/** A Bill's one live row, as its unique index counts them. */
export function isLiveRow({ state }: Pick<InvoiceRowState, 'state'>): boolean {
  return state === 'waiting' || state === 'sent' || state === 'authorised';
}

/**
 * The row after a provider's answer, or null when it changes nothing: one read
 * earlier than the answer the row holds, or one about another invoice.
 *
 * A cancellation counts from when it was requested; one nobody here asked for
 * counts from when we first saw it, and so does a new one after a denial.
 */
export function rowAfterAnswer({
  row,
  invoice,
  readAt,
}: RowAfterAnswerInput): InvoiceRowState | null {
  const { invoiceId, customerId, state } = invoice;
  const { stateReadAt, providerInvoiceId, sentAt } = row;
  if (providerInvoiceId && providerInvoiceId !== invoiceId) return null;
  if (
    stateReadAt &&
    compareInstants({ left: readAt, right: stateReadAt }) < 0
  ) {
    return null;
  }
  const next: InvoiceRowState = {
    ...row,
    state: OUR_STATE[state],
    sentAt: sentAt ?? readAt,
    stateReadAt: readAt,
    providerInvoiceId: invoiceId,
    providerCustomerId: customerId,
  };
  if (state === 'cancelling' || state === 'cancelled') {
    const requestedAt = row.cancelDeniedAt ? null : row.cancelRequestedAt;
    return {
      ...next,
      cancelRequestedAt: requestedAt ?? readAt,
      cancelDeniedAt: null,
    };
  }
  if (state === 'cancel-denied') {
    return {
      ...next,
      cancelRequestedAt: row.cancelRequestedAt ?? readAt,
      cancelDeniedAt: row.cancelDeniedAt ?? readAt,
    };
  }
  return next;
}

/** Whether an answer says more than when it was read. */
export function isNewAnswer({ row, invoice, readAt }: RowAfterAnswerInput) {
  const next = rowAfterAnswer({ row, invoice, readAt });
  if (!next) return false;
  return (
    next.state !== row.state ||
    next.providerInvoiceId !== row.providerInvoiceId ||
    next.cancelRequestedAt !== row.cancelRequestedAt ||
    next.cancelDeniedAt !== row.cancelDeniedAt
  );
}

/** One reference found twice: always the same one, the oldest live, else the oldest. */
export function adoptedInvoiceOf({
  invoices,
}: AdoptedInvoiceInput): ProviderInvoice | undefined {
  return invoices.find(isLiveAtProvider) ?? invoices[0];
}
