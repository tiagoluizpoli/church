import type { DocReply } from './doc-reply';

/**
 * A customer's notification, the same on the list and update pages (200).
 * The list wraps it as every list reply does
 * (https://docs.asaas.com/reference/listagem-e-paginacao).
 */
export const notificationReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/recuperar-notificacoes-de-um-cliente',
    'https://docs.asaas.com/reference/atualizar-notificacao-existente',
  ],
  status: 200,
  body: {
    object: 'notification',
    id: 'not_wuGp97JeCr7G',
    customer: 'cus_000005401844',
    enabled: true,
    emailEnabledForProvider: true,
    smsEnabledForProvider: true,
    emailEnabledForCustomer: true,
    smsEnabledForCustomer: true,
    phoneCallEnabledForCustomer: false,
    whatsappEnabledForCustomer: false,
    event: 'PAYMENT_CREATED',
    scheduleOffset: 1,
    deleted: false,
  },
};

/**
 * The events a customer's notifications cover, from the same page's
 * `event` enum.
 */
export const NOTIFICATION_EVENTS = [
  'PAYMENT_CREATED',
  'PAYMENT_UPDATED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_DUEDATE_WARNING',
  'SEND_LINHA_DIGITAVEL',
];
