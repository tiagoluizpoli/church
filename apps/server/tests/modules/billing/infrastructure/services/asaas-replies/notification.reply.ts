import type { DocReply } from './doc-reply';

/**
 * A notification of a customer made with `notificationDisabled: true`, the
 * same on the list and update pages (200). Recorded from the sandbox on 2026-12-24: every
 * channel is off, yet `enabled` stays true until it is switched off.
 */
export const notificationReply: DocReply = {
  pages: [
    'https://docs.asaas.com/reference/recuperar-notificacoes-de-um-cliente',
    'https://docs.asaas.com/reference/atualizar-notificacao-existente',
  ],
  status: 200,
  body: {
    object: 'notification',
    id: 'not_a1b2c3d4e5f6g7h8',
    customer: 'cus_000000000001',
    enabled: true,
    emailEnabledForProvider: false,
    smsEnabledForProvider: false,
    emailEnabledForCustomer: false,
    smsEnabledForCustomer: false,
    phoneCallEnabledForCustomer: false,
    whatsappEnabledForCustomer: false,
    event: 'PAYMENT_RECEIVED',
    scheduleOffset: 0,
    deleted: false,
  },
};

/** The eight notifications a customer is made with; two events come twice. */
export const NOTIFICATIONS = [
  { event: 'PAYMENT_RECEIVED', scheduleOffset: 0 },
  { event: 'PAYMENT_OVERDUE', scheduleOffset: 0 },
  { event: 'PAYMENT_DUEDATE_WARNING', scheduleOffset: 10 },
  { event: 'PAYMENT_DUEDATE_WARNING', scheduleOffset: 0 },
  { event: 'PAYMENT_CREATED', scheduleOffset: 0 },
  { event: 'PAYMENT_UPDATED', scheduleOffset: 0 },
  { event: 'SEND_LINHA_DIGITAVEL', scheduleOffset: 0 },
  { event: 'PAYMENT_OVERDUE', scheduleOffset: 7 },
];
