import { sql } from 'drizzle-orm';
import {
  check,
  date,
  pgTable,
  primaryKey,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { bill } from './bills';

/**
 * An overdue Bill's Grace Period (spec #1552, section 6): one row per Bill and
 * timeline start, so a reopened Bill gets a new row. Overdue itself is never
 * stored; the row keeps what went out and the Lock date a last notice named.
 */
export const graceTimeline = pgTable(
  'grace_timeline',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bill.id, { onDelete: 'cascade' }),
    /** The timeline start, in the Church's time zone. */
    startsOn: date('starts_on', { mode: 'date' }).notNull(),
    firstNoticeSentAt: timestamp('first_notice_sent_at', {
      withTimezone: true,
      mode: 'date',
    }),
    reminderSentAt: timestamp('reminder_sent_at', {
      withTimezone: true,
      mode: 'date',
    }),
    lastNoticeSentAt: timestamp('last_notice_sent_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** The Lock date the sent last notice named: it never moves earlier. */
    namedLockOn: date('named_lock_on', { mode: 'date' }),
    lockAskedAt: timestamp('lock_asked_at', {
      withTimezone: true,
      mode: 'date',
    }),
  },
  (table) => [
    unique('grace_timeline_bill_start_unique').on(table.billId, table.startsOn),
    check(
      'grace_timeline_named_lock_check',
      sql`(${table.lastNoticeSentAt} is null) = (${table.namedLockOn} is null)`,
    ),
  ],
);

/** The 1st's debt reminder went out: one per Church and month. */
export const debtReminder = pgTable(
  'debt_reminder',
  {
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** The month's 1st, in the Church's time zone. */
    month: date('month', { mode: 'date' }).notNull(),
    sentAt: timestamp('sent_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.churchId, table.month] }),
    check(
      'debt_reminder_month_check',
      sql`extract(day from ${table.month}) = 1`,
    ),
  ],
);
