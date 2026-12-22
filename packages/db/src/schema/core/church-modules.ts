import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { church } from './church';

/**
 * Whether a Church's Module is on (spec #1549). `module` is the prefix its
 * permissions carry (`scheduling`). A Church with no row for a Module has it
 * off; Core and Billing are always on and have no row.
 */
export const churchModule = pgTable(
  'church_module',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    module: text('module').notNull(),
    isOn: boolean('is_on').notNull(),
    /** When `is_on` last changed: while off, when it went off. */
    changedAt: timestamp('changed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** A turn-off waiting for a running time block: asked when. */
    offRequestedAt: timestamp('off_requested_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * The earliest a waiting turn-off applies: the month's end once the Module
     * costs money (spec #1550). Null on one the previous application asked for.
     */
    offAppliesNotBefore: timestamp('off_applies_not_before', {
      withTimezone: true,
      mode: 'date',
    }),
    /** The latest time a waiting turn-off applies. */
    offLatestAt: timestamp('off_latest_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Who asked for the waiting turn-off; cleared if that User is deleted. */
    offRequestedById: text('off_requested_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.module] }),
    // The waiting turn-offs, in the order they fall due, and which may apply.
    index('church_module_off_waiting_idx')
      .on(
        table.offLatestAt,
        table.churchId,
        table.module,
        table.offAppliesNotBefore,
      )
      .where(sql`${table.offRequestedAt} is not null`),
    check(
      'church_module_off_waiting_check',
      // "applies not before" is never after the latest time. It may be left on a row
      // the previous application clears, which never writes it.
      sql`(${table.offRequestedAt} is null) = (${table.offLatestAt} is null) and (${table.offRequestedAt} is null or ${table.isOn}) and (${table.offAppliesNotBefore} is null or ${table.offLatestAt} is null or ${table.offAppliesNotBefore} <= ${table.offLatestAt})`,
    ),
  ],
);
