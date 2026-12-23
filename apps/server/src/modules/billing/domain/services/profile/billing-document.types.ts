/** The kind of document a Billing Profile's payer has. */
export type BillingDocumentType = 'cpf' | 'cnpj';

export interface NormaliseBillingDocumentInput {
  /** As typed: a mask (dots, slash, dash, spaces) and lowercase are accepted. */
  value: string;
}

export interface IsValidBillingDocumentInput {
  type: BillingDocumentType;
  /** Already normalised: uppercase, no mask. */
  document: string;
}

export interface DocumentValueInput {
  value: string;
}

export interface WeightedSumInput {
  /** Each character's value, left to right. */
  values: readonly number[];
}

export interface CheckDigitInput {
  sum: number;
}
