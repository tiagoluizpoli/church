import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * The Price Table (spec #1550): platform data, one row per paid Module, Member
 * Range and effective-from instant. Rows are only added, never edited: the
 * price in effect at an instant is the latest row effective at or before it.
 */
export const priceTable = pgTable(
  'price_table',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The paid Module's prefix (`scheduling`). */
    module: text('module').notNull(),
    /** The Member Range's position, from 1; Billing's domain has the boundaries. */
    memberRange: smallint('member_range').notNull(),
    /** The final monthly price in whole reais, tax included. */
    priceReais: integer('price_reais').notNull(),
    effectiveFrom: timestamp('effective_from', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    announcedAt: timestamp('announced_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    uniqueIndex('price_table_module_range_effective_idx').on(
      table.module,
      table.memberRange,
      table.effectiveFrom,
    ),
    check('price_table_price_check', sql`${table.priceReais} > 0`),
    check(
      'price_table_member_range_check',
      sql`${table.memberRange} between 1 and 6`,
    ),
  ],
);
