import type { CalendarDay } from '@lunalabs/time';
import type { BillingProfile } from '../../billing-profile';
import type { InvoiceTaxValues } from '../../services/invoice/invoice-settings.types';
import type { PaymentProviderName } from './payment-provider';

/**
 * The invoice seam (spec #1553, section 1): the one way Billing asks for a
 * Service Invoice. It stands beside the payment seam and is chosen with it.
 * Every implementation passes one contract suite.
 */

/** The provider's id for an invoice. */
export type ProviderInvoiceId = string;

/** Where an invoice stands at its provider. One we can't tell is `issuing`. */
export type ProviderInvoiceState =
  | 'issuing'
  | 'authorised'
  | 'refused'
  | 'cancelling'
  | 'cancelled'
  | 'cancel-denied';

/** No email and no phone: the provider must have nobody to write to. */
export type InvoicePayer = Omit<BillingProfile, 'email'>;

export interface InvoiceCustomer {
  /** Ours, one per Bill; never the Church's id, which the payment clean-up deletes by. */
  reference: string;
  /** The provider's id, when we know it; null looks it up by `reference`. */
  customerId: string | null;
  payer: InvoicePayer;
}

export interface IssueInvoiceInput {
  /** Ours: `serviceInvoiceReference` of the row. */
  reference: string;
  /** Made at the provider, or updated to this payer, before the invoice. */
  customer: InvoiceCustomer;
  amountCentavos: number;
  issueOn: CalendarDay;
  description: string;
  observations: string;
  taxValues: InvoiceTaxValues;
}

export interface ProviderInvoiceInput {
  invoiceId: ProviderInvoiceId;
}

export type ListInvoicesInput = ListInvoicesByReference | ListInvoicesByDay;

export interface ListInvoicesByReference {
  by: 'reference';
  reference: string;
}

export interface ListInvoicesByDay {
  by: 'day';
  /** That day included. */
  issuedSince: CalendarDay;
}

export interface ProviderInvoice {
  invoiceId: ProviderInvoiceId;
  customerId: string;
  reference: string;
  amountCentavos: number;
  issuedOn: CalendarDay;
  state: ProviderInvoiceState;
}

export interface ReadProviderInvoice extends ProviderInvoice {
  /** The PDF of a valid invoice, or null. Never stored and never logged. */
  pdfUrl: string | null;
}

export interface InvoiceProvider {
  /** Which provider this is: every row names the one it belongs to. */
  readonly provider: PaymentProviderName;
  /**
   * Asks for an invoice. NOT idempotent: issuing twice with one reference
   * makes two, so list the reference first. Only an `InvoiceProviderError`
   * saying `invalid-request` is a refusal of this invoice; any other failure
   * (the connection, the key, a permission, a rate limit) says nothing of it.
   */
  issue(input: IssueInvoiceInput): Promise<ProviderInvoice>;
  /** The only answer with the PDF link. Null for one the provider doesn't know. */
  read(input: ProviderInvoiceInput): Promise<ReadProviderInvoice | null>;
  /** Every match, oldest first. */
  list(input: ListInvoicesInput): Promise<ProviderInvoice[]>;
  /** Asks to cancel an authorised invoice; the city may take days, or deny it. */
  cancel(input: ProviderInvoiceInput): Promise<ProviderInvoice>;
}
