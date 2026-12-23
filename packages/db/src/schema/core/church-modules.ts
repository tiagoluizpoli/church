import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { church } from './church';
import { moduleTurnOffKindEnum } from './enums';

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
    /**
     * The latest time a waiting turn-off applies: set once, by the first look
     * that finds it due, the cap counted from then (spec #1552). Null until then.
     */
    offLatestAt: timestamp('off_latest_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Who asked for the waiting turn-off; cleared if that User is deleted. */
    offRequestedById: text('off_requested_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    /**
     * Who asked for the waiting turn-off: a person, or Billing. The value only
     * means something while a turn-off waits; clearing one sets it back.
     */
    offKind: moduleTurnOffKindEnum('off_kind').notNull().default('requested'),
    /** Locked (read-only) since then: on, every change refused (spec #1552). */
    lockedSince: timestamp('locked_since', {
      withTimezone: true,
      mode: 'date',
    }),
    /** A Lock waiting for a running time block: asked when. */
    lockRequestedAt: timestamp('lock_requested_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** The latest time the waiting Lock applies, set with `lock_requested_at`. */
    lockLatestAt: timestamp('lock_latest_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /**
     * Written only by the retention job (spec #1555): the `changed_at` the
     * warnings below were stored for; any other value means none were.
     */
    retentionFrom: timestamp('retention_from', {
      withTimezone: true,
      mode: 'date',
    }),
    /** The deletion day by the period, set with the first warning. */
    retentionDeletionOn: date('retention_deletion_on', { mode: 'string' }),
    /** When each warning was queued: never queued twice for one time off. */
    retentionFirstQueuedAt: timestamp('retention_first_queued_at', {
      withTimezone: true,
      mode: 'date',
    }),
    retentionLastQueuedAt: timestamp('retention_last_queued_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** When each warning counted: the Owner's bell stored in the inbox. */
    retentionFirstWarnedAt: timestamp('retention_first_warned_at', {
      withTimezone: true,
      mode: 'date',
    }),
    retentionLastWarnedAt: timestamp('retention_last_warned_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** When the data was deleted; later than `changed_at`: for this time off. */
    dataDeletedAt: timestamp('data_deleted_at', {
      withTimezone: true,
      mode: 'date',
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
    // The waiting Locks, in the order they fall due.
    index('church_module_lock_waiting_idx')
      .on(table.lockLatestAt, table.churchId, table.module)
      .where(sql`${table.lockRequestedAt} is not null`),
    check(
      'church_module_off_waiting_check',
      // An automatic turn-off waits; a latest time only on a waiting one, set
      // once a look found it due. "applies not before" is never after the
      // latest time. It may be left on a row the previous application clears,
      // which never writes it.
      sql`(${table.offKind} <> 'automatic' or ${table.offRequestedAt} is not null) and (${table.offLatestAt} is null or ${table.offRequestedAt} is not null) and (${table.offRequestedAt} is null or ${table.isOn}) and (${table.offAppliesNotBefore} is null or ${table.offLatestAt} is null or ${table.offAppliesNotBefore} <= ${table.offLatestAt})`,
    ),
    check(
      'church_module_lock_check',
      // Locked, or a Lock waiting, only while on; an applied Lock waits no more.
      sql`(${table.lockRequestedAt} is null) = (${table.lockLatestAt} is null) and ((${table.lockedSince} is null and ${table.lockRequestedAt} is null) or (${table.isOn} and (${table.lockedSince} is null or ${table.lockRequestedAt} is null)))`,
    ),
  ],
);
