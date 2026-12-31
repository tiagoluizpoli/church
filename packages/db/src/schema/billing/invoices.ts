import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { bill, PAYMENT_PROVIDERS } from './bills';

/** Where a Service Invoice stands for us; a cancellation in progress is `authorised`. */
export const SERVICE_INVOICE_STATES = [
  'waiting',
  'sent',
  'authorised',
  'refused',
  'cancelled',
] as const;

/** Who asked for it: the issuing job or the Platform Operator. */
export const SERVICE_INVOICE_ORIGINS = ['job', 'operator'] as const;

/**
 * A Service Invoice (nota fiscal) of a paid Bill (spec #1553, section 4): one
 * row per try, at most one of them live. The row stays as long as its Bill,
 * so it outlives the Church. It holds provider references and times only:
 * never payer data, a refusal's text (it may repeat payer data) or the PDF
 * link.
 */
export const serviceInvoice = pgTable(
  'service_invoice',
  {
    /** With a prefix, our reference at the provider. */
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bill.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    state: text('state', { enum: SERVICE_INVOICE_STATES }).notNull(),
    origin: text('origin', { enum: SERVICE_INVOICE_ORIGINS }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** When we last tried to send it. */
    triedAt: timestamp('tried_at', { withTimezone: true, mode: 'date' }),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
    /**
     * When the provider read whose state the row holds began: an older read
     * changes nothing.
     */
    stateReadAt: timestamp('state_read_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** The provider's id for the invoice. */
    providerInvoiceId: text('provider_invoice_id'),
    /** The provider's id for the Bill's invoice customer. */
    providerCustomerId: text('provider_customer_id'),
    /**
     * When the Platform Operator asked for the cancellation, or when we first
     * saw one made at the provider.
     */
    cancelRequestedAt: timestamp('cancel_requested_at', {
      withTimezone: true,
      mode: 'date',
    }),
    cancelDeniedAt: timestamp('cancel_denied_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * When the Platform Operator was last told that it is valid on an unpaid
     * Bill. Written after the report is sent, so a crash repeats it, never
     * loses it.
     */
    unpaidReportedAt: timestamp('unpaid_reported_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    uniqueIndex('service_invoice_one_live_per_bill_idx')
      .on(table.billId)
      .where(sql`${table.state} in ('waiting', 'sent', 'authorised')`),
    index('service_invoice_bill_idx').on(table.billId),
    unique('service_invoice_provider_invoice_unique').on(
      table.provider,
      table.providerInvoiceId,
    ),
    check(
      'service_invoice_provider_check',
      sql`${table.provider} in ('fake', 'asaas')`,
    ),
    check(
      'service_invoice_state_check',
      sql`${table.state} in ('waiting', 'sent', 'authorised', 'refused', 'cancelled')`,
    ),
    check(
      'service_invoice_origin_check',
      sql`${table.origin} in ('job', 'operator')`,
    ),
    // A refusal may come at once, with no invoice at the provider.
    check(
      'service_invoice_sent_check',
      sql`${table.state} not in ('sent', 'authorised') or (${table.sentAt} is not null and ${table.providerInvoiceId} is not null)`,
    ),
  ],
);
