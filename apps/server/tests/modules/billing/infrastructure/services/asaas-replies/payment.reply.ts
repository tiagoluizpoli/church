import type { DocReply } from './doc-reply';

/**
 * The charge example, the same on the create, read and list pages (200).
 * The simulated Asaas overwrites the fields it stores (`id`, `customer`,
 * `value`, `dueDate`, `status`, `externalReference`, `deleted`, the payment
 * days, `refunds`, the URLs and `billingType`). The docs' URLs are on
 * www.asaas.com, production's host; ours are rewritten to the sandbox's.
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
    id: 'pay_080225913252',
    dateCreated: '2017-03-10',
    customer: 'cus_G7Dvo4iphUNk',
    subscription: null,
    installment: null,
    checkoutSession: '356eb0c4-9eb7-4b7f-b2be-d9479af1d29f',
    paymentLink: null,
    value: 129.9,
    netValue: 124.9,
    originalValue: null,
    interestValue: null,
    description: 'Pedido 056984',
    billingType: 'BOLETO',
    creditCard: null,
    canBePaidAfterDueDate: true,
    pixTransaction: null,
    pixQrCodeId: null,
    status: 'PENDING',
    dueDate: '2017-06-10',
    originalDueDate: '2017-06-10',
    paymentDate: null,
    clientPaymentDate: null,
    installmentNumber: null,
    invoiceUrl: 'https://sandbox.asaas.com/i/080225913252',
    invoiceNumber: '00005101',
    externalReference: '056984',
    deleted: false,
    anticipated: false,
    anticipable: false,
    creditDate: '2017-06-10',
    estimatedCreditDate: '2017-06-10',
    transactionReceiptUrl: null,
    nossoNumero: '6453',
    bankSlipUrl: 'https://sandbox.asaas.com/b/pdf/080225913252',
    discount: null,
    fine: null,
    interest: null,
    split: null,
    postalService: false,
    daysAfterDueDateToRegistrationCancellation: null,
    chargeback: null,
    escrow: null,
    refunds: null,
    threeDSecureChallengeUrl: null,
  },
};

/**
 * One refund in a charge's `refunds`
 * (https://docs.asaas.com/reference/recuperar-uma-unica-cobranca, its
 * `PaymentRefundGetResponseDTO` example). `status`, `value` and the days are
 * overwritten.
 */
export const refundExample = {
  dateCreated: '2024-10-18 10:19:06',
  status: 'DONE',
  value: 40,
  endToEndIdentifier: null,
  description: null,
  effectiveDate: '2024-10-19 10:19:06',
  transactionReceiptUrl: null,
  refundedSplits: null,
};
