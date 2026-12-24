export interface ServiceInvoiceReferenceInput {
  /** The `service_invoice` row's id. */
  serviceInvoiceId: string;
}

export interface InvoiceCustomerReferenceInput {
  billId: string;
}

export interface InvoiceReferenceInput {
  /** As a provider lists it: anything the company's other work wrote too. */
  reference: string;
}
