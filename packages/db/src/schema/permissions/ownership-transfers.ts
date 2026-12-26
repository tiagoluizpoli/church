import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../core/auth';
import { church } from '../core/church';

/** `owner_changed`: the person who asked is no longer the Owner when it is due. */
export const ownershipTransferCancelReasonEnum = pgEnum(
  'ownership_transfer_cancel_reason',
  ['by_owner', 'receiver_left', 'owner_changed'],
);

/**
 * The Owner's request to hand the Church to another Church Member (#1544). It
 * is pending while it is neither completed nor cancelled, and takes effect in
 * the first run of `ownership.complete-transfers` from `effective_at` on.
 */
export const ownershipTransfer = pgTable(
  'ownership_transfer',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    /** The Owner who asked. */
    requestedById: text('requested_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Both links are empty once that person deletes their account (spec #1545). */
    receiverId: text('receiver_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    requestedAt: timestamp('requested_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    /** Fixed when it starts: a later change of the wait leaves it alone. */
    effectiveAt: timestamp('effective_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      mode: 'date',
    }),
    cancelledAt: timestamp('cancelled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    cancelReason: ownershipTransferCancelReasonEnum('cancel_reason'),
  },
  (table) => [
    uniqueIndex('ownership_transfer_one_pending_idx')
      .on(table.churchId)
      .where(
        sql`${table.completedAt} is null and ${table.cancelledAt} is null`,
      ),
    // What the job reads: the pending ones, longest due first.
    index('ownership_transfer_pending_effective_at_idx')
      .on(table.effectiveAt, table.id)
      .where(
        sql`${table.completedAt} is null and ${table.cancelledAt} is null`,
      ),
    check(
      'ownership_transfer_one_end_check',
      sql`${table.completedAt} is null or ${table.cancelledAt} is null`,
    ),
    check(
      'ownership_transfer_cancel_reason_check',
      sql`(${table.cancelledAt} is null) = (${table.cancelReason} is null)`,
    ),
    check(
      'ownership_transfer_receiver_check',
      sql`${table.receiverId} <> ${table.requestedById}`,
    ),
  ],
);
