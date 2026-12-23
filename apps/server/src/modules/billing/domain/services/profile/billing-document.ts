import type {
  CheckDigitInput,
  DocumentValueInput,
  IsValidBillingDocumentInput,
  NormaliseBillingDocumentInput,
  WeightedSumInput,
} from './billing-document.types';

const MASK = /[\s./-]/g;
const CPF = /^\d{11}$/;
/** The first 12 characters 0–9 or A–Z, the last two numeric check digits. */
const CNPJ = /^[0-9A-Z]{12}\d{2}$/;
/** One digit repeated: refused though its check digits fit, as in the Church Legal Profile. */
const ONE_REPEATED_DIGIT = /^(\d)\1+$/;
const ASCII_ZERO = 48;
const MODULUS = 11;
/** CNPJ weights run 2 to 9 from the right and start again: 5 4 3 2 9 8 7 6 5 4 3 2. */
const CNPJ_WEIGHT_CYCLE = 8;
const CNPJ_LOWEST_WEIGHT = 2;

/** The document as stored: uppercase, without its mask. */
export function normaliseBillingDocument({
  value,
}: NormaliseBillingDocumentInput): string {
  return value.replace(MASK, '').toUpperCase();
}

/**
 * Whether a normalised CPF or CNPJ has the right shape and check digits (spec
 * #1551 section 2). The CNPJ may be alphanumeric (IN RFB 2.229/2024): each
 * character is worth its ASCII code − 48. A document of one repeated digit
 * is refused.
 */
export function isValidBillingDocument({
  type,
  document,
}: IsValidBillingDocumentInput): boolean {
  if (type === 'cpf') return isValidCpf({ value: document });
  return isValidCnpj({ value: document });
}

function isValidCpf({ value }: DocumentValueInput): boolean {
  if (!CPF.test(value) || ONE_REPEATED_DIGIT.test(value)) return false;
  const digits = [...value].map(Number);
  const first = checkDigit({ sum: cpfSum({ values: digits.slice(0, 9) }) });
  const second = checkDigit({
    sum: cpfSum({ values: [...digits.slice(0, 9), first] }),
  });
  return digits[9] === first && digits[10] === second;
}

function isValidCnpj({ value }: DocumentValueInput): boolean {
  if (!CNPJ.test(value) || ONE_REPEATED_DIGIT.test(value)) return false;
  const values = [...value].map(
    (character) => character.charCodeAt(0) - ASCII_ZERO,
  );
  const first = checkDigit({ sum: cnpjSum({ values: values.slice(0, 12) }) });
  const second = checkDigit({
    sum: cnpjSum({ values: [...values.slice(0, 12), first] }),
  });
  return values[12] === first && values[13] === second;
}

/** CPF weights fall from one more than the count to 2: 10…2, then 11…2. */
function cpfSum({ values }: WeightedSumInput): number {
  return values.reduce(
    (sum, value, index) => sum + value * (values.length + 1 - index),
    0,
  );
}

function cnpjSum({ values }: WeightedSumInput): number {
  return values.reduce((sum, value, index) => {
    const fromRight = values.length - 1 - index;
    const weight = CNPJ_LOWEST_WEIGHT + (fromRight % CNPJ_WEIGHT_CYCLE);
    return sum + value * weight;
  }, 0);
}

/** Module 11: a remainder of 0 or 1 gives 0. */
function checkDigit({ sum }: CheckDigitInput): number {
  const remainder = sum % MODULUS;
  return remainder < 2 ? 0 : MODULUS - remainder;
}
