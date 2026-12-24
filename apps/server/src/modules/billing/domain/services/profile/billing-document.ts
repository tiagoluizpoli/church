import type {
  DocumentValueInput,
  IsValidBillingDocumentInput,
  NormaliseBillingDocumentInput,
  WeightedSumInput,
} from './billing-document.types';
import { checkDigit, isValidCnpj } from '@/modules/core/domain/cnpj';

const MASK = /[\s./-]/g;
const CPF = /^\d{11}$/;
/** One digit repeated: refused though its check digits fit, as in a CNPJ. */
const ONE_REPEATED_DIGIT = /^(\d)\1+$/;

/** The document as stored: uppercase, without its mask. */
export function normaliseBillingDocument({
  value,
}: NormaliseBillingDocumentInput): string {
  return value.replace(MASK, '').toUpperCase();
}

/**
 * Whether a normalised CPF or CNPJ has the right shape and check digits (spec
 * #1551 section 2). A document of one repeated digit is refused.
 */
export function isValidBillingDocument({
  type,
  document,
}: IsValidBillingDocumentInput): boolean {
  if (type === 'cpf') return isValidCpf({ value: document });
  return isValidCnpj({ cnpj: document });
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

/** CPF weights fall from one more than the count to 2: 10…2, then 11…2. */
function cpfSum({ values }: WeightedSumInput): number {
  return values.reduce(
    (sum, value, index) => sum + value * (values.length + 1 - index),
    0,
  );
}
