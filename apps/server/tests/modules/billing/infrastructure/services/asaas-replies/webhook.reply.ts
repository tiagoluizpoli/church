import type { DocReply } from './doc-reply';

/**
 * A webhook created (200). `url`, `sendType`, `events` and `email` are
 * overwritten with what was sent; `authToken` is never answered back.
 */
export const webhookReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/criar-novo-webhook'],
  status: 200,
  body: {
    id: 'bbf67496-1379-4b6d-a348-fd5fa229f1c',
    name: 'Nome Exemplo',
    url: 'https://www.example.com/webhook/asaas',
    email: 'john.doe@asaas.com.br',
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    hasAuthToken: true,
    sendType: 'SEQUENTIALLY',
    penalizedRequestsCount: 0,
    events: ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'],
  },
};
