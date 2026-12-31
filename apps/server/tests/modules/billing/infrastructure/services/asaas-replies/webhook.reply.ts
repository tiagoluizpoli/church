import type { DocReply } from './doc-reply';

/**
 * A webhook created (200), recorded from the sandbox on 2026-12-24 with an
 * invented id and address. `url`, `sendType`, `events` and `email` are
 * overwritten with what was sent; `authToken` is never answered back. Asaas
 * answers 400 instead when `events` names Pix Automático and the account has
 * none.
 */
export const webhookReply: DocReply = {
  pages: ['https://docs.asaas.com/reference/criar-novo-webhook'],
  status: 200,
  body: {
    id: 'bbf67496-1379-4b6d-a348-fd5fa229f1c1',
    name: 'Church payments',
    url: 'https://www.example.com/webhooks/payments/asaas',
    email: 'operator@example.com',
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    hasAuthToken: true,
    sendType: 'NON_SEQUENTIALLY',
    penalizedRequestsCount: 0,
    events: ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'],
  },
};
