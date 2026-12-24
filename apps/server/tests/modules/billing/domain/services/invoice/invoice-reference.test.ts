import { expect, it } from 'vitest';
import {
  invoiceCustomerReference,
  serviceInvoiceReference,
} from '@/modules/billing/domain/services/invoice/invoice-reference';

const ID = 'b1954000-0000-4000-8000-000000000001';

it('marks our invoices and their customers at the provider as ours', () => {
  expect(serviceInvoiceReference({ serviceInvoiceId: ID })).toBe(
    `church-nfse-${ID}`,
  );
  expect(invoiceCustomerReference({ billId: ID })).toBe(
    `church-nfse-payer-${ID}`,
  );
});
