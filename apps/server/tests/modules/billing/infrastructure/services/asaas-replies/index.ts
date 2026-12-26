import { customerReply } from './customer.reply';
import { customerDeletedReply } from './customer-deleted.reply';
import type { DocReply } from './doc-reply';
import {
  badRequestReply,
  forbiddenReply,
  invalidActionReply,
  invalidDataReply,
  notFoundReply,
  rateLimitReply,
  removedCustomerReply,
  serverErrorReply,
  unauthorizedReply,
} from './errors.reply';
import { identificationFieldReply } from './identification-field.reply';
import { invoiceReply } from './invoice.reply';
import { listReply } from './list.reply';
import { notificationReply } from './notification.reply';
import { paymentReply } from './payment.reply';
import { paymentDeletedReply } from './payment-deleted.reply';
import { pixAutomaticAuthorizationReply } from './pix-automatic-authorization.reply';
import { pixAutomaticInstructionReply } from './pix-automatic-instruction.reply';
import { pixAutomaticWebhookEventReply } from './pix-automatic-webhook-event.reply';
import { pixQrCodeReply } from './pix-qr-code.reply';
import { webhookReply } from './webhook.reply';
import { webhookEventReply } from './webhook-event.reply';

/** Every reply the simulated Asaas answers from. */
export const DOC_REPLIES: DocReply[] = [
  customerReply,
  customerDeletedReply,
  notificationReply,
  listReply,
  paymentReply,
  paymentDeletedReply,
  pixQrCodeReply,
  identificationFieldReply,
  webhookReply,
  webhookEventReply,
  pixAutomaticAuthorizationReply,
  pixAutomaticInstructionReply,
  pixAutomaticWebhookEventReply,
  invoiceReply,
  badRequestReply,
  invalidActionReply,
  invalidDataReply,
  removedCustomerReply,
  unauthorizedReply,
  notFoundReply,
  forbiddenReply,
  rateLimitReply,
  serverErrorReply,
];
