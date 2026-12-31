/** Why an invoice provider refused a call. */
export type InvoiceProviderRefusal =
  | 'invalid-request'
  | 'unknown-invoice'
  | 'wrong-state';

export interface InvoiceProviderErrorInput {
  refusal: InvoiceProviderRefusal;
  message: string;
}

/**
 * An invoice provider refused a call. Never carries the provider's own text,
 * which may repeat payer data: messages name the invoice or our reference only.
 */
export class InvoiceProviderError extends Error {
  readonly refusal: InvoiceProviderRefusal;

  constructor({ refusal, message }: InvoiceProviderErrorInput) {
    super(message);
    this.name = 'InvoiceProviderError';
    this.refusal = refusal;
  }
}
