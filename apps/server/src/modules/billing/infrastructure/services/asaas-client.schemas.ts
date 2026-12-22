import { z } from 'zod';

/**
 * The parts of Asaas's replies the adapter reads, checked on arrival so a
 * changed reply fails loudly instead of being misread. Each names its page;
 * every other field Asaas sends is ignored.
 */

/** https://docs.asaas.com/reference/recuperar-um-unico-cliente */
export const asaasCustomerSchema = z.object({
  id: z.string().min(1),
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
  externalReference: z.string().nullish(),
  deleted: z.boolean().optional(),
  paymentDate: z.string().nullish(),
  clientPaymentDate: z.string().nullish(),
  confirmedDate: z.string().nullish(),
  invoiceUrl: z.string().nullish(),
  bankSlipUrl: z.string().nullish(),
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
 * event id, its type and the charge. Pix Automático's events (ticket 8a) add
 * their own target.
 */
export const asaasWebhookEventSchema = z.object({
  id: z.string().min(1),
  event: z.string().min(1),
  payment: z.object({ id: z.string().min(1) }),
});
