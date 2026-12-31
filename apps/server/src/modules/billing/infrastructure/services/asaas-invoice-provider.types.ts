import type { AsaasApi, AsaasInvoice } from './asaas-client.types';
import type {
  InvoiceCustomer,
  InvoicePayer,
  ProviderInvoice,
} from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import type { InvoiceProviderError } from '@/modules/billing/domain/errors/invoice-provider-error';
import type { InvoiceTaxValues } from '@/modules/billing/domain/services/invoice/invoice-settings.types';

export interface AsaasInvoiceProviderInput {
  client: AsaasApi;
}

export interface AsaasInvoiceInput {
  invoice: AsaasInvoice;
}

export interface AsaasInvoicePayerInput {
  /** Ours, one per Bill. */
  reference: string;
  payer: InvoicePayer;
}

export interface AsaasInvoiceTaxesInput {
  taxValues: InvoiceTaxValues;
}

export interface AsaasSaveCustomerInput {
  customer: InvoiceCustomer;
  /** What to throw when Asaas rejects the payer's data. */
  refused: InvoiceProviderError;
}

export interface AsaasInvoiceNoticesInput {
  /** Asaas's id for the customer. */
  customer: string;
}

export interface AsaasRefusableInput<Reply> {
  ask: () => Promise<Reply>;
  /** What to throw for an HTTP code that is a refusal. */
  refusals: Partial<Record<number, InvoiceProviderError>>;
}

export interface AsaasSortedInvoicesInput {
  invoices: ProviderInvoice[];
}
