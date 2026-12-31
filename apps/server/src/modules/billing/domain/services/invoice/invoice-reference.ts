import type {
  InvoiceCustomerReferenceInput,
  InvoiceReferenceInput,
  ServiceInvoiceReferenceInput,
} from './invoice-reference.types';

/** Tells our invoices at the provider from those of the company's other work. */
export const INVOICE_REFERENCE_PREFIX = 'church-nfse-';

/** Our reference for one try, at the provider. */
export function serviceInvoiceReference({
  serviceInvoiceId,
}: ServiceInvoiceReferenceInput): string {
  return `${INVOICE_REFERENCE_PREFIX}${serviceInvoiceId}`;
}

/** The row a reference names; undefined for one not of ours. */
export function serviceInvoiceIdOf({
  reference,
}: InvoiceReferenceInput): string | undefined {
  if (!reference.startsWith(INVOICE_REFERENCE_PREFIX)) return undefined;
  return reference.slice(INVOICE_REFERENCE_PREFIX.length);
}

/**
 * Our reference for a Bill's invoice customer. Never the Church's id: the
 * payment clean-up finds customers by it and deletes them.
 */
export function invoiceCustomerReference({
  billId,
}: InvoiceCustomerReferenceInput): string {
  return `${INVOICE_REFERENCE_PREFIX}payer-${billId}`;
}
