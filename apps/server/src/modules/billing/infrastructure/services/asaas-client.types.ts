import type { z } from 'zod';
import type {
  asaasCustomerListSchema,
  asaasCustomerSchema,
  asaasIdentificationFieldSchema,
  asaasNotificationListSchema,
  asaasNotificationSchema,
  asaasPaymentListSchema,
  asaasPaymentSchema,
  asaasPixAutomaticAuthorizationListSchema,
  asaasPixAutomaticAuthorizationSchema,
  asaasPixAutomaticInstructionListSchema,
  asaasPixAutomaticInstructionSchema,
  asaasPixQrCodeSchema,
  asaasRefundSchema,
  asaasWebhookSchema,
} from './asaas-client.schemas';

/** Sends one request and answers the reply: the platform `fetch`, or a test's. */
export type AsaasHttp = (request: Request) => Promise<Response>;

export interface AsaasClientInput {
  /** `ASAAS_API_KEY`, sent as the `access_token` header. */
  apiKey: string;
  /** Defaults to the platform `fetch`. */
  http?: AsaasHttp;
  /** Defaults to 20 seconds; a request past it is aborted. */
  timeoutMs?: number;
}

export type AsaasCustomer = z.infer<typeof asaasCustomerSchema>;
export type AsaasCustomerList = z.infer<typeof asaasCustomerListSchema>;
export type AsaasNotification = z.infer<typeof asaasNotificationSchema>;
export type AsaasNotificationList = z.infer<typeof asaasNotificationListSchema>;
export type AsaasRefund = z.infer<typeof asaasRefundSchema>;
export type AsaasPayment = z.infer<typeof asaasPaymentSchema>;
export type AsaasPaymentList = z.infer<typeof asaasPaymentListSchema>;
export type AsaasPixQrCode = z.infer<typeof asaasPixQrCodeSchema>;
export type AsaasIdentificationField = z.infer<
  typeof asaasIdentificationFieldSchema
>;
export type AsaasWebhook = z.infer<typeof asaasWebhookSchema>;
export type AsaasPixAutomaticAuthorization = z.infer<
  typeof asaasPixAutomaticAuthorizationSchema
>;
export type AsaasPixAutomaticAuthorizationList = z.infer<
  typeof asaasPixAutomaticAuthorizationListSchema
>;
export type AsaasPixAutomaticInstruction = z.infer<
  typeof asaasPixAutomaticInstructionSchema
>;
export type AsaasPixAutomaticInstructionList = z.infer<
  typeof asaasPixAutomaticInstructionListSchema
>;

/**
 * The whole customer body (https://docs.asaas.com/reference/criar-novo-cliente):
 * the two required fields, notices off, and the Church's id. No email, phone
 * or address.
 */
export interface AsaasCustomerBody {
  name: string;
  cpfCnpj: string;
  notificationDisabled: true;
  /** The Church's id: what a retried create looks the customer up by. */
  externalReference: string;
}

export interface AsaasCreateCustomerInput {
  body: AsaasCustomerBody;
}

export interface AsaasUpdateCustomerInput {
  id: string;
  body: AsaasCustomerBody;
}

export interface AsaasIdInput {
  id: string;
}

export interface AsaasPageInput {
  offset: number;
  /** 1 to 100. */
  limit: number;
}

/** https://docs.asaas.com/reference/listar-clientes: the filter the adapter uses. */
export interface AsaasListCustomersInput extends AsaasPageInput {
  externalReference: string;
}

export interface AsaasListNotificationsInput extends AsaasPageInput {
  customer: string;
}

/** https://docs.asaas.com/reference/atualizar-notificacao-existente */
export interface AsaasNotificationBody {
  enabled: false;
}

export interface AsaasUpdateNotificationInput {
  id: string;
  body: AsaasNotificationBody;
}

/** https://docs.asaas.com/reference/criar-nova-cobranca */
export type AsaasPaymentBody =
  | AsaasOrdinaryPaymentBody
  | AsaasPixAutomaticPaymentBody;

interface AsaasPaymentBodyBase {
  customer: string;
  /** Reais, two decimals. */
  value: number;
  /** `yyyy-MM-dd`. */
  dueDate: string;
  /** The Bill's id: what a retry looks the charge up by. */
  externalReference: string;
}

export interface AsaasOrdinaryPaymentBody extends AsaasPaymentBodyBase {
  /** The payer chooses Pix, boleto or card on Asaas's page. */
  billingType: 'UNDEFINED';
  /** The boleto's validity after the due day (Q10). */
  daysAfterDueDateToRegistrationCancellation: number;
}

/**
 * A charge through an active Pix Automático authorization
 * (https://docs.asaas.com/docs/pix-automatico-implementacao): Pix only,
 * created 2 to 10 business days before its due day.
 */
export interface AsaasPixAutomaticPaymentBody extends AsaasPaymentBodyBase {
  billingType: 'PIX';
  pixAutomaticAuthorizationId: string;
}

/** https://docs.asaas.com/reference/atualizar-cobranca-existente: the one field the adapter changes. */
export interface AsaasUpdatePaymentInput {
  id: string;
  body: { externalReference: string };
}

export interface AsaasCreatePaymentInput {
  body: AsaasPaymentBody;
}

/** https://docs.asaas.com/reference/listar-cobrancas: the filters the adapter uses. */
export interface AsaasListPaymentsInput extends AsaasPageInput {
  externalReference?: string;
  status?: string;
  customer?: string;
  billingType?: string;
}

/**
 * https://docs.asaas.com/reference/criar-uma-autorizacao-pix-automatico: a
 * monthly authorization with no fixed value, its charges created by us
 * (`MANUAL`) and retried three times in seven days, and an immediate QR
 * code whose payment is the first.
 */
export interface AsaasPixAutomaticAuthorizationBody {
  frequency: 'MONTHLY';
  /** Ours, at most 35 characters: the Church's id without hyphens. */
  contractId: string;
  /** `yyyy-MM-dd`: the first month charged after the immediate payment. */
  startDate: string;
  customerId: string;
  paymentCreationMode: 'MANUAL';
  retryPolicy: 'ALLOW_THREE_IN_SEVEN_DAYS';
  immediateQrCode: {
    /** How long the QR code can be paid. */
    expirationSeconds: number;
    /** Reais, two decimals: the first payment, the Bill's total. */
    originalValue: number;
  };
}

export interface AsaasCreatePixAutomaticAuthorizationInput {
  body: AsaasPixAutomaticAuthorizationBody;
}

/** https://docs.asaas.com/reference/listar-autorizacoes-pix-automatico: the filter the adapter uses. */
export interface AsaasListPixAutomaticAuthorizationsInput
  extends AsaasPageInput {
  customerId: string;
}

/** https://docs.asaas.com/reference/listar-instrucoes-de-pagamento-pix-automatico: the filter the adapter uses. */
export interface AsaasListPixAutomaticInstructionsInput extends AsaasPageInput {
  paymentId: string;
}

/** https://docs.asaas.com/reference/criar-retentativa-de-instrucao-de-pagamento-pix-automatico */
export interface AsaasRetryPixAutomaticInstructionInput {
  id: string;
  body: { dueDate: string };
}

/** https://docs.asaas.com/reference/criar-novo-webhook */
export interface AsaasWebhookBody {
  name: string;
  url: string;
  /** Where Asaas writes when the queue fails; the operator's, never a payer's. */
  email: string;
  enabled: true;
  interrupted: false;
  apiVersion: 3;
  /** Compared with the `asaas-access-token` header of every delivery. */
  authToken: string;
  /** Every payment is read again, so order never matters (spec #1551 section 7). */
  sendType: 'NON_SEQUENTIALLY';
  events: string[];
}

export interface AsaasCreateWebhookInput {
  body: AsaasWebhookBody;
}

export type AsaasMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type AsaasQuery = Readonly<Record<string, string | number | undefined>>;

export interface AsaasRequestInput<Schema extends z.ZodType> {
  method: AsaasMethod;
  /** Below `/v3`, ids already encoded. */
  path: string;
  query?: AsaasQuery;
  body?: unknown;
  schema: Schema;
}

export interface AsaasReplyTextInput {
  text: string;
}

export interface AsaasConfirmedInput {
  /** What Asaas answered: an id, and `deleted` for a removal. */
  reply: { id: string; deleted?: boolean };
  /** The id the request named. */
  id: string;
  path: string;
}

export interface AsaasRequestErrorInput {
  method: AsaasMethod;
  path: string;
  status: number;
  /** Asaas's error codes (`errors[].code`); never its descriptions, which may echo a payer. */
  codes: string[];
}

/** The calls the adapter and the operator command make; `AsaasClient` sends them. */
export interface AsaasApi {
  createCustomer(input: AsaasCreateCustomerInput): Promise<AsaasCustomer>;
  /** Null for a customer Asaas doesn't know; a removed one answers `deleted: true`. */
  getCustomer(input: AsaasIdInput): Promise<AsaasCustomer | null>;
  updateCustomer(input: AsaasUpdateCustomerInput): Promise<AsaasCustomer>;
  listCustomers(input: AsaasListCustomersInput): Promise<AsaasCustomerList>;
  /** Succeeds for a customer Asaas no longer knows. */
  deleteCustomer(input: AsaasIdInput): Promise<void>;
  listCustomerNotifications(
    input: AsaasListNotificationsInput,
  ): Promise<AsaasNotificationList>;
  updateNotification(
    input: AsaasUpdateNotificationInput,
  ): Promise<AsaasNotification>;
  createPayment(input: AsaasCreatePaymentInput): Promise<AsaasPayment>;
  /** Null for a charge Asaas doesn't know. */
  getPayment(input: AsaasIdInput): Promise<AsaasPayment | null>;
  listPayments(input: AsaasListPaymentsInput): Promise<AsaasPaymentList>;
  deletePayment(input: AsaasIdInput): Promise<void>;
  getPixQrCode(input: AsaasIdInput): Promise<AsaasPixQrCode>;
  getIdentificationField(
    input: AsaasIdInput,
  ): Promise<AsaasIdentificationField>;
  createWebhook(input: AsaasCreateWebhookInput): Promise<AsaasWebhook>;
  updatePayment(input: AsaasUpdatePaymentInput): Promise<AsaasPayment>;
  createPixAutomaticAuthorization(
    input: AsaasCreatePixAutomaticAuthorizationInput,
  ): Promise<AsaasPixAutomaticAuthorization>;
  /** Null for an authorization Asaas doesn't know. */
  getPixAutomaticAuthorization(
    input: AsaasIdInput,
  ): Promise<AsaasPixAutomaticAuthorization | null>;
  listPixAutomaticAuthorizations(
    input: AsaasListPixAutomaticAuthorizationsInput,
  ): Promise<AsaasPixAutomaticAuthorizationList>;
  cancelPixAutomaticAuthorization(
    input: AsaasIdInput,
  ): Promise<AsaasPixAutomaticAuthorization>;
  listPixAutomaticInstructions(
    input: AsaasListPixAutomaticInstructionsInput,
  ): Promise<AsaasPixAutomaticInstructionList>;
  retryPixAutomaticInstruction(
    input: AsaasRetryPixAutomaticInstructionInput,
  ): Promise<AsaasPixAutomaticInstruction>;
}
