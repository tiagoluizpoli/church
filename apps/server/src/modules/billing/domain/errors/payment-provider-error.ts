/** Why a payment provider refused a call. */
export type PaymentProviderRefusal =
  | 'below-minimum'
  | 'unknown-customer'
  | 'unknown-charge'
  | 'unknown-authorization'
  | 'not-payable'
  | 'notices-still-on'
  | 'wrong-state'
  | 'invalid-request';

export interface PaymentProviderErrorInput {
  refusal: PaymentProviderRefusal;
  message: string;
}

/**
 * A payment provider refused a call. Never carries a payer's name or
 * document: messages name the charge or customer reference only.
 */
export class PaymentProviderError extends Error {
  readonly refusal: PaymentProviderRefusal;

  constructor({ refusal, message }: PaymentProviderErrorInput) {
    super(message);
    this.name = 'PaymentProviderError';
    this.refusal = refusal;
  }
}
