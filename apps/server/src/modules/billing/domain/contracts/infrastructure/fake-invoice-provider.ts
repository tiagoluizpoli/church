import type {
  InvoiceProvider,
  ProviderInvoice,
  ProviderInvoiceInput,
} from './invoice-provider';

/**
 * The fake invoice provider, and what only a fake can do: be told what the
 * city hall answered. A control on an invoice in the wrong state is refused.
 */
export interface FakeInvoiceProvider extends InvoiceProvider {
  authorise(input: ProviderInvoiceInput): Promise<ProviderInvoice>;
  refuse(input: ProviderInvoiceInput): Promise<ProviderInvoice>;
  /** On one with no cancellation asked, it stands for one made in the provider's panel. */
  finishCancellation(input: ProviderInvoiceInput): Promise<ProviderInvoice>;
  /** As above: also a denial of a cancellation asked for in the panel. */
  denyCancellation(input: ProviderInvoiceInput): Promise<ProviderInvoice>;
}
