export interface IsValidCnpjInput {
  /** Already normalised: uppercase, no mask. */
  cnpj: string;
}

export interface CnpjSumInput {
  /** Each character's value, left to right. */
  values: readonly number[];
}

export interface CheckDigitInput {
  sum: number;
}
