import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';

/** Overdue is never stored: Billing's overdue rule answers it (#1552). */
export const BILL_STATUSES = [
  'unpaid',
  'paid',
  'nothing-to-pay',
  'forgiven',
] as const;

/** Why a Bill is forgiven; the Church never sees a Waiver's own reason. */
export const BILL_FORGIVEN_REASONS = ['below_minimum', 'waived'] as const;

/** What a Bill was paid with. */
export const BILL_PAID_WITH = ['pix', 'boleto', 'card'] as const;

export const BILL_LINE_KINDS = ['full', 'pro-rated'] as const;

export const PAYMENT_HISTORY_KINDS = [
  'paid',
  'refunded',
  'partial-refund',
  'chargeback-requested',
  'chargeback-lost',
  'paid-twice',
] as const;

/**
 * A Church's Bill for a month (spec #1551, section 3): one per Church and
 * month, issued on the 1st in the Church's time zone. Amounts are integer
 * centavos. The payer snapshot is the Billing Profile as it stood at issue,
 * every column empty when none was saved; it may hold a CPF that is no User's.
 * A Bill outlives its Church (Q24, #1545 W8): deleting the Church empties the
 * link (SET NULL), and the Bill stays, hidden, for our books until the
 * accountant's period ends. Deleting it after that is not B3's.
 */
export const bill = pgTable(
  'bill',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Empty once the Church is deleted. */
    churchId: uuid('church_id').references(() => church.id, {
      onDelete: 'set null',
    }),
    /** The month's 1st, in the Church's time zone. */
    month: date('month', { mode: 'date' }).notNull(),
    issuedAt: timestamp('issued_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    dueOn: date('due_on', { mode: 'date' }).notNull(),
    memberCount: integer('member_count').notNull(),
    /** The Member Range's position, from 1, and the members it holds. */
    memberRange: smallint('member_range').notNull(),
    memberRangeFrom: integer('member_range_from').notNull(),
    /** Null for the last Range. */
    memberRangeUpTo: integer('member_range_up_to'),
    totalCentavos: integer('total_centavos').notNull(),
    /** The Church's name at issue. */
    churchName: text('church_name').notNull(),
    payerLegalName: text('payer_legal_name'),
    payerDocumentType: text('payer_document_type'),
    payerDocument: text('payer_document'),
    payerEmail: text('payer_email'),
    payerStreet: text('payer_street'),
    payerNumber: text('payer_number'),
    payerComplement: text('payer_complement'),
    payerBairro: text('payer_bairro'),
    payerCity: text('payer_city'),
    payerUf: text('payer_uf'),
    payerCep: text('payer_cep'),
    /**
     * When a payer was given to the Bill after issue; null when issued with
     * one (or still without). The overdue rule reads it (#1552).
     */
    payerAttachedAt: timestamp('payer_attached_at', {
      withTimezone: true,
      mode: 'date',
    }),
    status: text('status', { enum: BILL_STATUSES }).notNull(),
    /** The day the payer paid. */
    paidOn: date('paid_on', { mode: 'date' }),
    /** What it was paid with; null when the provider doesn't say. A reopened Bill keeps it, so read it only on a paid one. */
    paidWith: text('paid_with', { enum: BILL_PAID_WITH }),
    /** When we learnt it was paid. */
    paidLearntAt: timestamp('paid_learnt_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** When a paid Bill went back to unpaid (a refund or a chargeback). */
    backToUnpaidAt: timestamp('back_to_unpaid_at', {
      withTimezone: true,
      mode: 'date',
    }),
    forgivenReason: text('forgiven_reason', { enum: BILL_FORGIVEN_REASONS }),
    /** When the Owner and Finance were told it was issued (spec #1551 section 9). */
    issuedToldAt: timestamp('issued_told_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * When its "Bill issued" Transactional email was queued for the Billing
     * Profile's email, or skipped as an Owner's or Finance member's.
     */
    issuedEmailedAt: timestamp('issued_emailed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * Since when its "Payment confirmed" waits for the Service Invoice (spec
     * #1553, section 8); null when none waits.
     */
    paymentConfirmedWaitsSince: timestamp('payment_confirmed_waits_since', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    unique('bill_church_month_unique').on(table.churchId, table.month),
    // The overdue rule's reads start from unpaid Bills by due day (#1552).
    index('bill_unpaid_due_on_idx')
      .on(table.dueOn)
      .where(sql`${table.status} = 'unpaid'`),
    check('bill_month_check', sql`extract(day from ${table.month}) = 1`),
    check('bill_total_check', sql`${table.totalCentavos} >= 0`),
    check(
      'bill_status_check',
      sql`${table.status} in ('unpaid', 'paid', 'nothing-to-pay', 'forgiven')`,
    ),
    check(
      'bill_paid_with_check',
      sql`${table.paidWith} is null OR ${table.paidWith} in ('pix', 'boleto', 'card')`,
    ),
    check(
      'bill_forgiven_reason_check',
      sql`(${table.status} = 'forgiven') = (${table.forgivenReason} is not null) AND (${table.forgivenReason} is null OR ${table.forgivenReason} in ('below_minimum', 'waived'))`,
    ),
    check(
      'bill_payer_check',
      sql`num_nonnulls(${table.payerLegalName}, ${table.payerDocumentType}, ${table.payerDocument}, ${table.payerEmail}, ${table.payerStreet}, ${table.payerNumber}, ${table.payerBairro}, ${table.payerCity}, ${table.payerUf}, ${table.payerCep}) in (0, 10) AND (${table.payerComplement} is null OR ${table.payerLegalName} is not null)`,
    ),
  ],
);

/** One line of a Bill: a Module's full month, or a pro-rated part. */
export const billLine = pgTable(
  'bill_line',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bill.id, { onDelete: 'cascade' }),
    /** The paid Module's prefix (`scheduling`). */
    module: text('module').notNull(),
    kind: text('kind', { enum: BILL_LINE_KINDS }).notNull(),
    /** The first and last day it covers, both included. */
    firstDay: date('first_day', { mode: 'date' }).notNull(),
    lastDay: date('last_day', { mode: 'date' }).notNull(),
    days: smallint('days').notNull(),
    /** Per month, in whole reais, as in effect on the Bill's 1st. */
    unitPriceReais: integer('unit_price_reais').notNull(),
    amountCentavos: integer('amount_centavos').notNull(),
  },
  (table) => [
    unique('bill_line_bill_module_kind_unique').on(
      table.billId,
      table.module,
      table.kind,
    ),
    check('bill_line_kind_check', sql`${table.kind} in ('full', 'pro-rated')`),
    check('bill_line_days_check', sql`${table.lastDay} >= ${table.firstDay}`),
    check('bill_line_amount_check', sql`${table.amountCentavos} >= 0`),
  ],
);

/**
 * A month a Church was looked at for its Bill: one per Church and month, with
 * the Bill, or none when there was nothing to bill. Its row is what makes the
 * month's covered days count for the next Bill.
 */
export const billedMonth = pgTable(
  'billed_month',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** The month's 1st, in the Church's time zone. */
    month: date('month', { mode: 'date' }).notNull(),
    billId: uuid('bill_id')
      .unique('billed_month_bill_unique')
      .references(() => bill.id, { onDelete: 'restrict' }),
    settledAt: timestamp('settled_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.month] }),
    check(
      'billed_month_month_check',
      sql`extract(day from ${table.month}) = 1`,
    ),
  ],
);

/** The providers `BILLING_PROVIDER` can name that keep state. */
export const PAYMENT_PROVIDERS = ['fake', 'asaas'] as const;

export const CHARGE_KINDS = ['ordinary', 'pix-automatic'] as const;

/**
 * A Pix Automático authorization's state as the provider last told it:
 * pending until its first payment activates it, then active until it ends.
 * `cancelled` is our own cancel; `revoked` is one the provider ended while we
 * still held it live (the payer cancelled it at the bank).
 */
export const PIX_AUTOMATIC_AUTHORIZATION_STATES = [
  'pending',
  'active',
  'cancelled',
  'expired',
  'refused',
  'revoked',
] as const;

/**
 * A Church's Pix Automático authorization at the provider (spec #1551
 * section 8). At most one is pending or active per Church; an ended one is
 * kept with when it ended. It holds only the provider's reference.
 */
export const pixAutomaticAuthorization = pgTable(
  'pix_automatic_authorization',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    /** The provider's id for the authorization. */
    reference: text('reference').notNull(),
    state: text('state', {
      enum: PIX_AUTOMATIC_AUTHORIZATION_STATES,
    }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** When we learnt its first payment activated it. */
    activatedAt: timestamp('activated_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** When we learnt it was cancelled, expired, refused or revoked. */
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    unique('pix_automatic_authorization_reference_unique').on(
      table.provider,
      table.reference,
    ),
    uniqueIndex('pix_automatic_authorization_one_live_per_church_idx')
      .on(table.churchId)
      .where(sql`${table.state} in ('pending', 'active')`),
    check(
      'pix_automatic_authorization_provider_check',
      sql`${table.provider} in ('fake', 'asaas')`,
    ),
    check(
      'pix_automatic_authorization_state_check',
      sql`${table.state} in ('pending', 'active', 'cancelled', 'expired', 'refused', 'revoked')`,
    ),
    check(
      'pix_automatic_authorization_ended_check',
      sql`(${table.endedAt} is null) = (${table.state} in ('pending', 'active'))`,
    ),
  ],
);

/** A charge's state as the provider last told it (the port's normalized states). */
export const CHARGE_STATES = [
  'payable',
  'paid',
  'refunded',
  'chargeback-requested',
  'chargeback-lost',
  'cancelled',
] as const;

/**
 * A charge of a Bill at the provider. A Bill has at most one payable charge
 * at a time: the old one is cancelled, and the cancel confirmed, before a new
 * one is created.
 */
export const charge = pgTable(
  'charge',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bill.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: PAYMENT_PROVIDERS }).notNull(),
    /** The provider's id for the charge. */
    reference: text('reference').notNull(),
    kind: text('kind', { enum: CHARGE_KINDS }).notNull(),
    /**
     * The Pix Automático authorization a Pix Automático charge goes through;
     * cleared when the Church is deleted whole, while its Bill stays (Q24).
     */
    authorizationId: uuid('authorization_id').references(
      () => pixAutomaticAuthorization.id,
      { onDelete: 'set null' },
    ),
    /** How many of its Pix Automático attempts we learnt failed, each told once. */
    failedAttempts: integer('failed_attempts').notNull().default(0),
    state: text('state', { enum: CHARGE_STATES }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** When we learnt it was cancelled. */
    cancelledAt: timestamp('cancelled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * When the provider read whose state the charge holds began: an older
     * read changes nothing.
     */
    stateReadAt: timestamp('state_read_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    unique('charge_reference_unique').on(table.provider, table.reference),
    uniqueIndex('charge_one_payable_per_bill_idx')
      .on(table.billId)
      .where(sql`${table.state} = 'payable'`),
    check('charge_provider_check', sql`${table.provider} in ('fake', 'asaas')`),
    check(
      'charge_kind_check',
      sql`${table.kind} in ('ordinary', 'pix-automatic')`,
    ),
    check(
      'charge_authorization_kind_check',
      sql`${table.authorizationId} is null or ${table.kind} = 'pix-automatic'`,
    ),
    check('charge_failed_attempts_check', sql`${table.failedAttempts} >= 0`),
    check(
      'charge_state_check',
      sql`${table.state} in ('payable', 'paid', 'refunded', 'chargeback-requested', 'chargeback-lost', 'cancelled')`,
    ),
  ],
);

/**
 * A money event on a Bill, as the provider told it, on the charge it came
 * from. Each charge is paid, refunded whole, charged back and lost at most
 * once; a partial refund can come more than once.
 */
export const paymentHistory = pgTable(
  'payment_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bill.id, { onDelete: 'cascade' }),
    chargeId: uuid('charge_id')
      .notNull()
      .references(() => charge.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: PAYMENT_HISTORY_KINDS }).notNull(),
    amountCentavos: integer('amount_centavos').notNull(),
    /** The day it happened, at the provider. */
    happenedOn: date('happened_on', { mode: 'date' }).notNull(),
    learntAt: timestamp('learnt_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    check(
      'payment_history_kind_check',
      sql`${table.kind} in ('paid', 'refunded', 'partial-refund', 'chargeback-requested', 'chargeback-lost', 'paid-twice')`,
    ),
    check('payment_history_amount_check', sql`${table.amountCentavos} >= 0`),
    uniqueIndex('payment_history_charge_kind_idx')
      .on(table.chargeId, table.kind)
      .where(sql`${table.kind} <> 'partial-refund'`),
  ],
);
