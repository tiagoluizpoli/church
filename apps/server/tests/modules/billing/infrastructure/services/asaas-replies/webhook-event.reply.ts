import type { DocReply } from './doc-reply';

/**
 * A payment event as Asaas posts it to our endpoint, trimmed to the fields
 * that aren't the charge's (`payment` is overwritten with the charge's reply).
 * The `asaas-access-token` header carries the webhook's `authToken`
 * (https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook).
 * `status` is not an HTTP status here: Asaas posts it.
 */
/** The event id of the documentation example, for tests that assert it. */
export const WEBHOOK_EVENT_ID =
  'evt_05b708f961d739ea7eba7e4db318f621&368604920';

export const webhookEventReply: DocReply = {
  pages: [
    'https://docs.asaas.com/docs/webhook-para-cobrancas',
    'https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook',
  ],
  status: 200,
  body: {
    id: WEBHOOK_EVENT_ID,
    event: 'PAYMENT_RECEIVED',
    dateCreated: '2024-06-12 16:45:03',
    account: {
      id: '47ed0d25-f9fb-4b35-b23a-d8895caf92b7',
      ownerId: null,
    },
    payment: {},
  },
};
