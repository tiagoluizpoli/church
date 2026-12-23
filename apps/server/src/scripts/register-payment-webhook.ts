import type {
  AsaasApi,
  AsaasWebhook,
  AsaasWebhookBody,
} from '@/modules/billing/infrastructure/services/asaas-client.types';

/** Where Asaas posts payment events (spec #1551 section 7), outside `/api/v1`. */
export const PAYMENT_WEBHOOK_PATH = '/webhooks/payments/asaas';

/**
 * The payment events Billing reads a charge again for
 * (https://docs.asaas.com/docs/webhook-para-cobrancas), and Pix Automático's,
 * read again by authorization or charge. The webhook is a hint only: every
 * one is applied by reading the charge or the authorization again.
 */
export const PAYMENT_WEBHOOK_EVENTS = [
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_RECEIVED_IN_CASH_UNDONE',
  'PAYMENT_DELETED',
  'PAYMENT_RESTORED',
  'PAYMENT_REFUNDED',
  'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
  'PAYMENT_AWAITING_CHARGEBACK_REVERSAL',
  'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED',
  // Pix Automático (https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico):
  // an authorization read again, or its charge's instruction.
  'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED',
  'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_CANCELLED',
  'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_EXPIRED',
  'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_REFUSED',
  'PIX_AUTOMATIC_RECURRING_PAYMENT_INSTRUCTION_SCHEDULED',
  'PIX_AUTOMATIC_RECURRING_PAYMENT_INSTRUCTION_REFUSED',
  'PIX_AUTOMATIC_RECURRING_PAYMENT_INSTRUCTION_CANCELLED',
];

export interface RegisterPaymentWebhookInput {
  client: AsaasApi;
  /** `ASAAS_WEBHOOK_TOKEN`: Asaas sends it back as `asaas-access-token`. */
  webhookToken: string;
  /** The server's public address, `https://…`, with no path. */
  baseUrl: string;
  /** Where Asaas writes when deliveries fail: the Platform Operator's. */
  alertEmail: string;
}

/**
 * Registers our webhook at Asaas (https://docs.asaas.com/reference/criar-novo-webhook)
 * with `sendType: NON_SEQUENTIALLY`: every payment is read again, so order
 * never matters, and a sequential queue that pauses would hold every event
 * behind it (spec #1551 section 7).
 */
export async function registerPaymentWebhook({
  client,
  webhookToken,
  baseUrl,
  alertEmail,
}: RegisterPaymentWebhookInput): Promise<AsaasWebhook> {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.pathname !== '/' || base.search) {
    throw new Error(
      `--base-url must be the server's https address with no path, not "${baseUrl}".`,
    );
  }
  const body: AsaasWebhookBody = {
    name: 'Church payments',
    url: new URL(PAYMENT_WEBHOOK_PATH, base).toString(),
    email: alertEmail,
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    authToken: webhookToken,
    sendType: 'NON_SEQUENTIALLY',
    events: PAYMENT_WEBHOOK_EVENTS,
  };
  return await client.createWebhook({ body });
}
