import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { PAYMENT_PROVIDERS } from './bills';

/**
 * What Billing keeps of its payment provider (spec #1551, sections 6, 7 and
 * 11): provider references only, never a payer's name or document, and never
 * a webhook's payload.
 */

/** A Church's customer at a provider: one per Church and provider. */
export const providerCustomer = pgTable(
  'provider_customer',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    /** The provider's id for the customer. */
    reference: text('reference').notNull(),
    /** When the customer's provider notices were last read back as off. */
    noticesCheckedAt: timestamp('notices_checked_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.provider] }),
    unique('provider_customer_reference_unique').on(
      table.provider,
      table.reference,
    ),
    check(
      'provider_customer_provider_check',
      sql`${table.provider} in ('fake', 'asaas')`,
    ),
  ],
);

/**
 * A webhook's hint: which charge (or Pix Automático authorization, ticket 8a)
 * to read again. The payload is never stored. One per provider event id, so a
 * redelivered event stores nothing. The Church is the charge's, when the
 * charge is ours: the hint goes with the Church.
 */
export const paymentHint = pgTable(
  'payment_hint',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    eventId: text('event_id').notNull(),
    /** The provider's event type, as it names it. */
    type: text('type').notNull(),
    chargeReference: text('charge_reference'),
    authorizationReference: text('authorization_reference'),
    churchId: uuid('church_id').references(() => church.id, {
      onDelete: 'cascade',
    }),
    receivedAt: timestamp('received_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    processedAt: timestamp('processed_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    unique('payment_hint_event_unique').on(table.provider, table.eventId),
    index('payment_hint_unprocessed_idx')
      .on(table.receivedAt, table.id)
      .where(sql`${table.processedAt} is null`),
    check(
      'payment_hint_provider_check',
      sql`${table.provider} in ('fake', 'asaas')`,
    ),
    check(
      'payment_hint_target_check',
      sql`num_nonnulls(${table.chargeReference}, ${table.authorizationReference}) = 1`,
    ),
  ],
);

export const PROVIDER_CLEAN_UP_KINDS = [
  'delete-church-customers',
  'cancel-authorization',
  'cancel-charge',
] as const;

/**
 * A call owed to the provider: `billing.clean-provider` makes it and removes
 * the row. After a Church was deleted whole (#1545 W8), delete its customers,
 * found by our reference for them, the Church's id, or cancel its Pix
 * Automático authorization (spec #1551 section 8). Or cancel a charge no Bill
 * keeps, or one beside the payment that settled its Bill. It holds only the
 * provider's reference, or the deleted Church's id, which is no person's data.
 */
export const providerCleanUp = pgTable(
  'provider_clean_up',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    kind: text('kind', { enum: PROVIDER_CLEAN_UP_KINDS }).notNull(),
    reference: text('reference').notNull(),
    requestedAt: timestamp('requested_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    unique('provider_clean_up_unique').on(
      table.provider,
      table.kind,
      table.reference,
    ),
    check(
      'provider_clean_up_provider_check',
      sql`${table.provider} in ('fake', 'asaas')`,
    ),
    check(
      'provider_clean_up_kind_check',
      sql`${table.kind} in ('delete-church-customers', 'cancel-authorization', 'cancel-charge')`,
    ),
  ],
);
