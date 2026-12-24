import type { Instant } from '@lunalabs/time';
import type { ProviderInvoice } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';

/** Where a Service Invoice stands for us; a cancellation in progress is `authorised`. */
export type ServiceInvoiceState =
  | 'waiting'
  | 'sent'
  | 'authorised'
  | 'refused'
  | 'cancelled';

/** What a provider's answer may change on a `service_invoice` row. */
export interface InvoiceRowState {
  state: ServiceInvoiceState;
  sentAt: Instant | null;
  /** When the read whose state it holds began. */
  stateReadAt: Instant | null;
  providerInvoiceId: string | null;
  providerCustomerId: string | null;
  cancelRequestedAt: Instant | null;
  cancelDeniedAt: Instant | null;
}

export interface RowAfterAnswerInput {
  row: InvoiceRowState;
  /** The invoice the row holds, when the same read shows it beside another. */
  own?: ProviderInvoice;
  invoice: ProviderInvoice;
  /** When the call began. */
  readAt: Instant;
}

export interface AdoptedInvoiceInput {
  /** Oldest first, as the provider lists them. */
  invoices: ProviderInvoice[];
  /** The one the row holds, if any. */
  ownId?: string | null;
}
