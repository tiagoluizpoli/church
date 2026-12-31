import { formatMonthName } from '@lunalabs/time';
import type {
  InvoiceDescriptionInput,
  InvoiceObservationsInput,
  InvoicePayerInput,
} from './invoice-content.types';
import type { InvoicePayer } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';

/** A Service Invoice is a Brazilian tax document, whatever anyone's language. */
export const INVOICE_LOCALE = 'pt-BR';

/** The company's own: the day on its tax documents, whatever the Church's. */
export const INVOICE_TIME_ZONE = 'America/Sao_Paulo';

/** `março/2027`. */
function monthOf({ month }: InvoiceObservationsInput): string {
  const name = formatMonthName({ day: month, locale: INVOICE_LOCALE });
  const [year] = month.split('-');
  return `${name}/${year}`;
}

export function invoiceDescription({
  month,
  moduleNames,
}: InvoiceDescriptionInput): string {
  const modules = [...new Set(moduleNames)].join(', ');
  return `Licença de uso do software — ${monthOf({ month })}: ${modules}`;
}

export function invoiceObservations(input: InvoiceObservationsInput): string {
  return `Fatura de ${monthOf(input)}`;
}

/**
 * Whose data goes on it (spec #1553, O1): the Bill's snapshot, but for an
 * operator's replacement while the current profile has the same CPF or CNPJ.
 * Never the email.
 */
export function invoicePayerOf({
  snapshot,
  profile,
  origin,
  isReplacement,
}: InvoicePayerInput): InvoicePayer {
  const mayCorrect = isReplacement && origin === 'operator';
  if (!mayCorrect || !profile) return snapshot;
  const { legalName, documentType, document, address } = profile;
  const isSamePayer =
    documentType === snapshot.documentType && document === snapshot.document;
  if (!isSamePayer) return snapshot;
  return { legalName, documentType, document, address };
}
