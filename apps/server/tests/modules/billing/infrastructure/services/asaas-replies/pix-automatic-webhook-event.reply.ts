import type { DocReply } from './doc-reply';

/**
 * A Pix Automático authorization's event as Asaas posts it to our endpoint
 * (https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico), trimmed to
 * the fields that aren't the authorization's (`authorization` is
 * overwritten with the authorization's reply). `status` is not an HTTP
 * status here: Asaas posts it.
 */
export const pixAutomaticWebhookEventReply: DocReply = {
  pages: ['https://docs.asaas.com/docs/eventos-para-pix-autom%C3%A1tico'],
  status: 200,
  body: {
    id: 'evt_8f1c3a9d2b7e4f60a1c5d3e9b2f7a4c1&912345678',
    event: 'PIX_AUTOMATIC_RECURRING_AUTHORIZATION_ACTIVATED',
    dateCreated: '2025-06-01 10:00:00',
    account: {
      id: '47ed0d25-f9fb-4b35-b23a-d8895caf92b7',
      ownerId: null,
    },
    authorization: {},
  },
};
