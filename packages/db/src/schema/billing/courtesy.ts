import { date, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { church } from '../core/church';

/**
 * A Courtesy (spec #1554, section 4): one row per period the Platform
 * Operator grants a Church free use of its paid Modules. Its start never
 * moves, and its end never moves before 30 days from the day of the change,
 * so whether it was in force at a past instant never changes.
 */
export const courtesyPeriod = pgTable(
  'courtesy_period',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** The last day in force, in the Church's time zone; null is open-ended. */
    until: date('until', { mode: 'date' }),
    /** When its ending notice went out; cleared when its end changes. */
    endingNoticeSentAt: timestamp('ending_notice_sent_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [index('courtesy_period_church_idx').on(table.churchId)],
);
