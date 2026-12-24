import { z } from 'zod';
import {
  billIssuedNotificationDataSchema,
  billOverdueNotificationDataSchema,
  paymentAttemptFailedNotificationDataSchema,
  paymentConfirmedNotificationDataSchema,
} from './billing-notification-kinds';
import { requiredChurchIdentitySchema } from '@/modules/core/domain/notification-kinds';

/** The outbox message kind of Billing's Transactional emails (ADR-0008). */
export const BILLING_TRANSACTIONAL_KIND = 'billing.transactional';

/** The provider's page of the charge to pay; null where it has none. */
const paymentUrl = z.url().nullable();

/**
 * The provider's id of the charge `paymentUrl` is of. Null with no payable
 * charge; missing on a row queued before #1913. Never shown.
 */
const chargeReference = z.string().min(1).nullable().optional();

const addressed = {
  /** The Billing Profile's email when queued: no Owner's or Finance member's. */
  to: z.email(),
  ...requiredChurchIdentitySchema.shape,
};

/**
 * What a Billing Transactional email's outbox row holds: the money event's
 * facts, frozen when it was queued, and the address it goes to.
 */
export const billingTransactionalPayloadSchema = z.discriminatedUnion(
  'notice',
  [
    billIssuedNotificationDataSchema
      .extend({ link: z.literal('ready'), paymentUrl, chargeReference })
      .extend({ notice: z.literal('bill-issued'), ...addressed }),
    paymentConfirmedNotificationDataSchema.extend({
      notice: z.literal('payment-confirmed'),
      ...addressed,
    }),
    paymentAttemptFailedNotificationDataSchema.extend({
      notice: z.literal('payment-attempt-failed'),
      paymentUrl,
      chargeReference,
      ...addressed,
    }),
    // The three overdue notices only; a reopened Bill and the debt reminder go to members.
    billOverdueNotificationDataSchema.extend({
      notice: z.literal('bill-overdue'),
      ...addressed,
    }),
  ],
);

export type BillingTransactionalPayload = z.infer<
  typeof billingTransactionalPayloadSchema
>;
