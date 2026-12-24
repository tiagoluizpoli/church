import type { Instant } from '@lunalabs/time';

/** Where a Service Invoice stands for us, as its row holds it. */
export type StoredServiceInvoiceState =
  | 'waiting'
  | 'sent'
  | 'authorised'
  | 'refused'
  | 'cancelled';

/**
 * How a Bill's Service Invoice reads to the Church: Em emissão, Baixar,
 * Atrasada or Cancelada (spec #1553, section 9).
 */
export type ServiceInvoiceStanding = 'issuing' | 'ready' | 'late' | 'cancelled';

/** One try at a Bill's Service Invoice, as far as its standing goes. */
export interface ServiceInvoiceTry {
  state: StoredServiceInvoiceState;
  createdAt: Instant;
}

export interface ServiceInvoiceStandingInput {
  /** The Bill's live try, else its newest; null with none. */
  invoice: ServiceInvoiceTry | null;
  /** The Bill is `paid` now: not refunded, nor refunded and then waived. */
  isBillPaid: boolean;
  /** Invoices are on and the Bill qualifies: the job will make its row. */
  willBeIssued: boolean;
  at: Instant;
}
