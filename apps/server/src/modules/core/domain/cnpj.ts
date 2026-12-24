import type {
  CheckDigitInput,
  CnpjSumInput,
  IsValidCnpjInput,
} from './cnpj.types';

/** The first 12 characters 0–9 or A–Z, the last two numeric check digits. */
const CNPJ = /^[0-9A-Z]{12}\d{2}$/;
/** One digit repeated: refused though its check digits fit. */
const ONE_REPEATED_DIGIT = /^(\d)\1+$/;
const ASCII_ZERO = 48;
const MODULUS = 11;
/** CNPJ weights run 2 to 9 from the right and start again: 5 4 3 2 9 8 7 6 5 4 3 2. */
const CNPJ_WEIGHT_CYCLE = 8;
const CNPJ_LOWEST_WEIGHT = 2;

/**
 * Whether a normalised CNPJ has the right shape and check digits. It may be
 * alphanumeric (IN RFB 2.229/2024): each character is worth its ASCII code − 48.
 */
export function isValidCnpj({ cnpj }: IsValidCnpjInput): boolean {
  if (!CNPJ.test(cnpj) || ONE_REPEATED_DIGIT.test(cnpj)) return false;
  const values = [...cnpj].map(
    (character) => character.charCodeAt(0) - ASCII_ZERO,
  );
  const first = checkDigit({ sum: cnpjSum({ values: values.slice(0, 12) }) });
  const second = checkDigit({
    sum: cnpjSum({ values: [...values.slice(0, 12), first] }),
  });
  return values[12] === first && values[13] === second;
}

function cnpjSum({ values }: CnpjSumInput): number {
  return values.reduce((sum, value, index) => {
    const fromRight = values.length - 1 - index;
    const weight = CNPJ_LOWEST_WEIGHT + (fromRight % CNPJ_WEIGHT_CYCLE);
    return sum + value * weight;
  }, 0);
}

/** The check digit of a CNPJ or a CPF, module 11: a remainder of 0 or 1 gives 0. */
export function checkDigit({ sum }: CheckDigitInput): number {
  const remainder = sum % MODULUS;
  return remainder < 2 ? 0 : MODULUS - remainder;
}
