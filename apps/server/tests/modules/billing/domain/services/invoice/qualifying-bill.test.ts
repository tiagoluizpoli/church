import { describe, expect, it } from 'vitest';
import { qualifiesForInvoice } from '@/modules/billing/domain/services/invoice/qualifying-bill';
import {
  INVOICES_FROM,
  QUALIFYING_BILL_CASES,
} from '@/tests/test-support/qualifying-bill-cases';

describe('qualifiesForInvoice', () => {
  it.each(QUALIFYING_BILL_CASES)('$name: $qualifies', ({
    status,
    totalCentavos,
    paidOn,
    qualifies,
  }) => {
    expect(
      qualifiesForInvoice({
        status,
        totalCentavos,
        paidOn,
        opensOn: INVOICES_FROM,
      }),
    ).toBe(qualifies);
  });
});
