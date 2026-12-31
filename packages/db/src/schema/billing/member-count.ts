import { sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';

/**
 * A Church's Member Range count for a month (spec #1550): one row per Church
 * and month in the Church's time zone, written by the `billing.count-members`
 * job. The highest only goes up within its month.
 */
export const memberCount = pgTable(
  'member_count',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** The month's 1st, in the Church's time zone. */
    month: date('month', { mode: 'date' }).notNull(),
    /** The highest count of the Church's `member` rows so far this month. */
    highestCount: integer('highest_count').notNull(),
    /** When the job last counted the Church. */
    countedAt: timestamp('counted_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** The Member Range notices sent this month (ticket #1766). */
    rangeNoticesSent: text('range_notices_sent')
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.month] }),
    check(
      'member_count_month_check',
      sql`extract(day from ${table.month}) = 1`,
    ),
    check('member_count_highest_check', sql`${table.highestCount} >= 0`),
  ],
);
