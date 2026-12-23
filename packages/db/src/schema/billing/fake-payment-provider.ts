import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * The fake payment provider's own state (spec #1551 section 5): what a real
 * provider keeps on its side, stored here so the deployed `modules`
 * environment and local runs keep it. Nothing outside the fake reads these
 * tables. They hold no payer name or document.
 */

/** A provider customer. Its id is the reference the provider answers. */
export const fakeProviderCustomer = pgTable('fake_provider_customer', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Our reference for the customer, the Church's id; no foreign key, as at a provider. */
  churchId: uuid('church_id').notNull(),
  /** The provider's notices still on for this customer; a new customer starts with all of them. */
  enabledNotices: text('enabled_notices').array().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  /** Set by "delete customer"; a deleted customer is never answered again. */
  deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
});

export const FAKE_AUTHORIZATION_STATUSES = [
  'created',
  'active',
  'cancelled',
  'expired',
  'refused',
] as const;

/**
 * A Pix Automático authorization. Its id is the reference the provider
 * answers. Created with its first payment, active once that is paid.
 */
export const fakeProviderAuthorization = pgTable(
  'fake_provider_authorization',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => fakeProviderCustomer.id, { onDelete: 'cascade' }),
    /** Our reference for the authorization: the Church's id without hyphens. */
    contractId: text('contract_id').notNull(),
    status: text('status', { enum: FAKE_AUTHORIZATION_STATUSES }).notNull(),
    /** The charge of its immediate QR code; no foreign key, as at a provider. */
    firstChargeId: uuid('first_charge_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Idempotent by our reference while it is created or active.
    uniqueIndex('fake_provider_authorization_live_contract_idx')
      .on(table.contractId)
      .where(sql`${table.status} in ('created', 'active')`),
  ],
);

export const FAKE_INSTRUCTION_STATUSES = [
  'awaiting',
  'scheduled',
  'refused',
  'cancelled',
  'done',
] as const;

export const FAKE_CHARGE_STATUSES = [
  'payable',
  'paid',
  'refunded',
  'chargeback-requested',
  'chargeback-lost',
  'cancelled',
] as const;

/** A charge. Its id is the reference the provider answers. */
export const fakeProviderCharge = pgTable(
  'fake_provider_charge',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => fakeProviderCustomer.id, { onDelete: 'cascade' }),
    /** Our reference for the charge, the Bill's id. */
    reference: text('reference').notNull(),
    amountCents: integer('amount_cents').notNull(),
    dueDay: date('due_day', { mode: 'date' }).notNull(),
    /** The last day the boleto can be paid. */
    boletoValidUntil: date('boleto_valid_until', { mode: 'date' }).notNull(),
    status: text('status', { enum: FAKE_CHARGE_STATUSES }).notNull(),
    paidOn: date('paid_on', { mode: 'date' }),
    refundedCents: integer('refunded_cents').notNull().default(0),
    refundedOn: date('refunded_on', { mode: 'date' }),
    chargebackLostOn: date('chargeback_lost_on', { mode: 'date' }),
    /** The authorization a Pix Automático charge goes through; null for an ordinary one. */
    authorizationId: uuid('authorization_id').references(
      () => fakeProviderAuthorization.id,
      { onDelete: 'cascade' },
    ),
    /** Its payment instruction's status; null without an authorization. */
    instructionStatus: text('instruction_status', {
      enum: FAKE_INSTRUCTION_STATUSES,
    }),
    /** 0 for the first attempt, then one more for each retry. */
    instructionAttempt: integer('instruction_attempt').notNull().default(0),
    /** The day the instruction settles on: the due day, then each retry's. */
    instructionDueDay: date('instruction_due_day', { mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    /** When its state last changed, for "find changed charges". */
    changedAt: timestamp('changed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    // Idempotent by our reference: one live charge per reference. Live is
    // payable, paid, refunded in part or with a chargeback requested; after a
    // cancel, a whole refund or a lost chargeback the Bill is charged anew.
    uniqueIndex('fake_provider_charge_live_reference_idx')
      .on(table.reference)
      .where(
        sql`${table.status} in ('payable', 'paid', 'chargeback-requested') or (${table.status} = 'refunded' and ${table.refundedCents} < ${table.amountCents})`,
      ),
    index('fake_provider_charge_customer_idx').on(table.customerId),
    check('fake_provider_charge_amount_check', sql`${table.amountCents} > 0`),
    check(
      'fake_provider_charge_refunded_check',
      sql`${table.refundedCents} between 0 and ${table.amountCents}`,
    ),
    check(
      'fake_provider_charge_instruction_check',
      sql`(${table.authorizationId} is null) = (${table.instructionStatus} is null)`,
    ),
  ],
);

/**
 * An event the fake emitted, as a provider's webhook would carry it. Its id
 * is the event id; parsing a webhook accepts only an id written here.
 */
export const fakeProviderEvent = pgTable(
  'fake_provider_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The order the fake emitted its events in. */
    position: integer('position').generatedAlwaysAsIdentity(),
    chargeId: uuid('charge_id').references(() => fakeProviderCharge.id, {
      onDelete: 'cascade',
    }),
    /** Set instead of the charge for an authorization's event. */
    authorizationId: uuid('authorization_id').references(
      () => fakeProviderAuthorization.id,
      { onDelete: 'cascade' },
    ),
    type: text('type').notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('fake_provider_event_position_idx').on(table.position),
    index('fake_provider_event_charge_idx').on(table.chargeId),
    index('fake_provider_event_authorization_idx').on(table.authorizationId),
    check(
      'fake_provider_event_target_check',
      sql`num_nonnulls(${table.chargeId}, ${table.authorizationId}) = 1`,
    ),
  ],
);
