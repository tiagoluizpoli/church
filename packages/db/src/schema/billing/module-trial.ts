import { sql } from 'drizzle-orm';
import {
  check,
  date,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';

/**
 * A paid Module's Trial and charging (spec #1550): one row per Church and
 * Module, written at its first turn-on and never started again. Days are in
 * the Church's time zone.
 */
export const moduleTrial = pgTable(
  'module_trial',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** The paid Module's prefix (`scheduling`). */
    module: text('module').notNull(),
    /** When the first turn-on was confirmed. */
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** The Trial's last free day. */
    lastDay: date('last_day', { mode: 'date' }).notNull(),
    /** The day the Module costs money from: after the Trial, or its turn-on after it. */
    chargeableFrom: date('chargeable_from', { mode: 'date' }).notNull(),
    /** The Trial-ending notices sent, by the days before its end they warn of. */
    noticeDaysSent: smallint('notice_days_sent')
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.module] }),
    check(
      'module_trial_chargeable_check',
      sql`${table.chargeableFrom} > ${table.lastDay}`,
    ),
  ],
);
