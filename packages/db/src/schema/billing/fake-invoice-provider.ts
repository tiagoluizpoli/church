import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

/** An invoice's state at a provider, as the fake keeps it. */
export const FAKE_INVOICE_STATES = [
  'issuing',
  'authorised',
  'refused',
  'cancelling',
  'cancelled',
  'cancel-denied',
] as const;

/**
 * The fake invoice provider's own state (spec #1553, section 1): what a real
 * provider keeps on its side. Nothing outside the fake reads it. It holds no
 * payer data and no PDF link.
 */
export const fakeProviderInvoice = pgTable(
  'fake_provider_invoice',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Our reference. Not unique: a provider takes the same one twice. */
    reference: text('reference').notNull(),
    /** Our reference for the customer, which the fake also answers as its id. */
    customerReference: text('customer_reference').notNull(),
    amountCents: integer('amount_cents').notNull(),
    issuedOn: date('issued_on', { mode: 'date' }).notNull(),
    state: text('state', { enum: FAKE_INVOICE_STATES }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    index('fake_provider_invoice_reference_idx').on(table.reference),
    check('fake_provider_invoice_amount_check', sql`${table.amountCents} > 0`),
    check(
      'fake_provider_invoice_state_check',
      sql`${table.state} in ('issuing', 'authorised', 'refused', 'cancelling', 'cancelled', 'cancel-denied')`,
    ),
  ],
);
