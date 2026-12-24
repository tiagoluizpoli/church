import type { DocReply } from './doc-reply';

/**
 * A charge made with what the adapter sends, the same on create, read, update
 * and list (200). Recorded from the sandbox on 2026-12-24; the ids, numbers and links are
 * invented. The simulated Asaas overwrites the fields it stores.
 */
export const paymentReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/criar-nova-cobranca',
    'https://docs.asaas.com/reference/recuperar-uma-unica-cobranca',
    'https://docs.asaas.com/reference/listar-cobrancas',
  ],
  status: 200,
  body: {
    object: 'payment',
    id: 'pay_0_a1b2c3d4e5f6g7',
    dateCreated: '2026-12-24',
    customer: 'cus_000000000001',
    checkoutSession: null,
    paymentLink: null,
    value: 5,
    netValue: 4.01,
    originalValue: null,
    interestValue: null,
    description: null,
    billingType: 'UNDEFINED',
    pixTransaction: null,
    status: 'PENDING',
    dueDate: '2026-12-29',
    originalDueDate: '2026-12-29',
    paymentDate: null,
    clientPaymentDate: null,
    installmentNumber: null,
    invoiceUrl: 'https://sandbox.asaas.com/i/0_a1b2c3d4e5f6g7',
    invoiceNumber: '00005101',
    walletButtonUrl: null,
    externalReference: 'b111c0de-0000-4000-8000-0000000000f1',
    deleted: false,
    anticipated: false,
    anticipable: false,
    creditDate: null,
    estimatedCreditDate: null,
    transactionReceiptUrl: null,
    nossoNumero: '00006543',
    bankSlipUrl: 'https://sandbox.asaas.com/b/pdf/0_a1b2c3d4e5f6g7',
    lastInvoiceViewedDate: null,
    lastBankSlipViewedDate: null,
    discount: {
      value: 0,
      limitDate: null,
      dueDateLimitDays: 0,
      type: 'FIXED',
    },
    fine: {
      value: 0,
      type: 'FIXED',
    },
    interest: {
      value: 0,
      type: 'PERCENTAGE',
    },
    postalService: false,
    daysAfterDueDateToRegistrationCancellation: 365,
    escrow: null,
    refunds: null,
  },
};

/**
 * One finished refund in a charge's `refunds`, recorded from a card charge
 * refunded whole on the sandbox on 2026-12-24: it names no `effectiveDate`.
 * `value` and the day are overwritten.
 */
export const refundReply = {
  dateCreated: '2026-12-24 13:58:40',
  status: 'DONE',
  value: 20,
  endToEndIdentifier: null,
  transactionReceiptUrl: null,
  description: null,
  refundedSplits: null,
};
