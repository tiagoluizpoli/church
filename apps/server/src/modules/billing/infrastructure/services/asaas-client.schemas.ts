import { z } from 'zod';
import type { AsaasPrefixedInvoiceListInput } from './asaas-client.types';

/**
 * The parts of Asaas's replies the adapter reads, checked on arrival so a
 * changed reply fails loudly instead of being misread. Each names its page;
 * every other field Asaas sends is ignored.
 */

/**
 * https://docs.asaas.com/reference/recuperar-um-unico-cliente. The reference
 * must be there, null or not: without it a search would read as "no match".
 */
export const asaasCustomerSchema = z.object({
  id: z.string().min(1),
  externalReference: z.string().nullable(),
  deleted: z.boolean().optional(),
});

/** https://docs.asaas.com/reference/listar-clientes */
export const asaasCustomerListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasCustomerSchema),
});

/** https://docs.asaas.com/reference/recuperar-notificacoes-de-um-cliente */
export const asaasNotificationSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  event: z.string().optional(),
  deleted: z.boolean().optional(),
});

/**
 * The customer's notices, a page at a time, as every list reply is
 * (https://docs.asaas.com/reference/listagem-e-paginacao).
 */
export const asaasNotificationListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasNotificationSchema),
});

/** https://docs.asaas.com/reference/recuperar-uma-unica-cobranca (`refunds`). */
export const asaasRefundSchema = z.object({
  dateCreated: z.string(),
  status: z.string(),
  value: z.number(),
  effectiveDate: z.string().nullish(),
});

/** https://docs.asaas.com/reference/recuperar-uma-unica-cobranca */
export const asaasPaymentSchema = z.object({
  id: z.string().min(1),
  customer: z.string().min(1),
  value: z.number(),
  dueDate: z.string(),
  status: z.string(),
  /** `UNDEFINED` lets the payer choose; `PIX` (Pix Automático's) has no boleto. */
  billingType: z.string().optional(),
  externalReference: z.string().nullish(),
  deleted: z.boolean().optional(),
  paymentDate: z.string().nullish(),
  clientPaymentDate: z.string().nullish(),
  confirmedDate: z.string().nullish(),
  invoiceUrl: z.string().nullish(),
  bankSlipUrl: z.string().nullish(),
  transactionReceiptUrl: z.string().nullish(),
  daysAfterDueDateToRegistrationCancellation: z.number().nullish(),
  refunds: z.array(asaasRefundSchema).nullish(),
});

/** https://docs.asaas.com/reference/listar-cobrancas */
export const asaasPaymentListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasPaymentSchema),
});

/** https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix */
export const asaasPixQrCodeSchema = z.object({
  encodedImage: z.string().min(1),
  payload: z.string().min(1),
  expirationDate: z.string().nullish(),
});

/** https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto */
export const asaasIdentificationFieldSchema = z.object({
  identificationField: z.string().min(1),
});

/** https://docs.asaas.com/reference/criar-novo-webhook */
export const asaasWebhookSchema = z.object({
  id: z.string().min(1),
  url: z.string(),
  sendType: z.string(),
});

/** https://docs.asaas.com/reference/remover-cliente, https://docs.asaas.com/reference/excluir-cobranca */
export const asaasDeletedSchema = z.object({
  deleted: z.boolean(),
  id: z.string(),
});

/** https://docs.asaas.com/reference/criar-novo-cliente (400, 401): `errors[].code`. */
export const asaasErrorsSchema = z.object({
  errors: z.array(z.object({ code: z.string() })),
});

/**
 * https://docs.asaas.com/docs/webhook-para-cobrancas (payload do evento): the
 * event id, its type and the charge.
 */
export const asaasWebhookEventSchema = z.object({
  id: z.string().min(1),
  event: z.string().min(1),
  payment: z.object({ id: z.string().min(1) }),
});

/**
 * https://docs.asaas.com/reference/recuperar-uma-unica-autorizacao-pix-automatico.
 * The QR code's `payload` and `encodedImage` come with the create's reply
 * (https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico).
 */
export const asaasPixAutomaticAuthorizationSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  contractId: z.string(),
  customerId: z.string().min(1),
  payload: z.string().nullish(),
  encodedImage: z.string().nullish(),
});

/** https://docs.asaas.com/reference/listar-autorizacoes-pix-automatico */
export const asaasPixAutomaticAuthorizationListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasPixAutomaticAuthorizationSchema),
});

/** https://docs.asaas.com/reference/recuperar-uma-unica-instrucao-de-pagamento-pix-automatico */
export const asaasPixAutomaticInstructionSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  dueDate: z.string(),
  paymentId: z.string().nullish(),
  /** Absent for the first attempt, then 1 to 3. */
  retryAttempt: z.number().int().nullish(),
});

/** https://docs.asaas.com/reference/listar-instrucoes-de-pagamento-pix-automatico */
export const asaasPixAutomaticInstructionListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasPixAutomaticInstructionSchema),
});

/**
 * https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico: an
 * authorization's event, its id and the authorization.
 */
export const asaasAuthorizationWebhookEventSchema = z.object({
  id: z.string().min(1),
  event: z.string().startsWith('PIX_AUTOMATIC_RECURRING_AUTHORIZATION_'),
  authorization: z.object({ id: z.string().min(1) }),
});

/**
 * https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico: a payment
 * instruction's event, which names its charge. PROVISIONAL: the page's
 * example shows no event id, so the instruction's id and status stand in
 * for one until ticket 12 (#1796) sees a real delivery.
 */
export const asaasInstructionWebhookEventSchema = z.object({
  id: z.string().min(1).optional(),
  event: z.string().startsWith('PIX_AUTOMATIC_RECURRING_PAYMENT_INSTRUCTION_'),
  paymentInstruction: z.object({
    id: z.string().min(1),
    status: z.string().min(1),
    paymentId: z.string().min(1),
  }),
});

/**
 * A Service Invoice, as the create, the cancel and the list answer it
 * (https://docs.asaas.com/reference/agendar-nota-fiscal). Asaas also sends
 * `statusDescription`, which may repeat the payer, and the PDF link: neither
 * is read here, so neither can reach a log.
 */
export const asaasInvoiceSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  customer: z.string().min(1),
  value: z.number(),
  effectiveDate: z.string(),
  externalReference: z.string().nullish(),
});

/** https://docs.asaas.com/reference/recuperar-uma-nota-fiscal: the one reply whose PDF link is read. */
export const asaasInvoiceWithPdfSchema = asaasInvoiceSchema.extend({
  pdfUrl: z.string().nullish(),
});

/** https://docs.asaas.com/reference/listar-notas-fiscais */
export const asaasInvoiceListSchema = z.object({
  hasMore: z.boolean(),
  data: z.array(asaasInvoiceSchema),
});

/** The same page, with only the entries whose reference has the prefix checked. */
export const asaasPrefixedInvoiceListSchema = ({
  referencePrefix,
}: AsaasPrefixedInvoiceListInput) =>
  asaasInvoiceListSchema.extend({
    data: z
      .array(z.looseObject({ externalReference: z.unknown().optional() }))
      .transform((entries) =>
        entries.filter(
          ({ externalReference }) =>
            typeof externalReference === 'string' &&
            externalReference.startsWith(referencePrefix),
        ),
      )
      .pipe(z.array(asaasInvoiceSchema)),
  });
