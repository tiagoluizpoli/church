import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from '../core/auth';
import { church } from '../core/church';
import { role, sector, volunteer } from '../core/core';
import { assignment } from './assignments';
import { shift } from './scheduling';

export const swapRequest = pgTable(
  'swap_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    // No FK: a removed Assignment keeps its closed request as history.
    assignmentId: uuid('assignment_id').notNull(),
    status: text('status').notNull(),
    note: text('note'),
    reply: text('reply'),
    raisedBy: text('raised_by')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    raisedAt: timestamp('raised_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    closedBy: text('closed_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'date' }),
    // "Looking into it": kept after the request closes, for the later 48h reminder.
    lookingBy: text('looking_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    lookingSince: timestamp('looking_since', {
      withTimezone: true,
      mode: 'date',
    }),
    // Whether the mark's holder shows it to the requester; cleared with the mark.
    lookingShared: boolean('looking_shared').notNull().default(false),
    // The undo window (UI: Desfazer) of the close that ended it: its held
    // Notifications' key and end. Cleared when the close is undone.
    undoKey: uuid('undo_key'),
    undoEndsAt: timestamp('undo_ends_at', { withTimezone: true, mode: 'date' }),
    // A cover's message to the person who took the spot; the requester's reuses `reply`.
    placedMessage: text('placed_message'),
    // Who took the spot when a cover put someone in; null when it was left open.
    replacementVolunteerId: uuid('replacement_volunteer_id').references(
      () => volunteer.id,
      { onDelete: 'set null' },
    ),
    // The Assignment a cover put someone in with, so they see they stepped
    // into a swap. Cleared when the cover is undone or that Assignment moves.
    replacementAssignmentId: uuid('replacement_assignment_id').references(
      () => assignment.id,
      { onDelete: 'set null' },
    ),
    // What undoing a cover puts back: the removed Assignment as it was and the
    // requester's last-told entry for it. Cleared when the cover is undone.
    coverRestore: jsonb('cover_restore'),
    // The spot it was raised on, written at raise, so a resolved request still
    // names its Shift, Role and Sector after its Assignment is gone.
    shiftId: uuid('shift_id').references(() => shift.id, {
      onDelete: 'set null',
    }),
    roleId: uuid('role_id').references(() => role.id, { onDelete: 'set null' }),
    sectorId: uuid('sector_id').references(() => sector.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    // One open request per Assignment.
    uniqueIndex('swap_request_open_assignment_idx')
      .on(table.assignmentId)
      .where(sql`${table.status} = 'open'`),
    index('swap_request_assignment_idx').on(table.assignmentId),
    index('swap_request_replacement_assignment_idx').on(
      table.replacementAssignmentId,
    ),
    check(
      'swap_request_status_check',
      sql`${table.status} IN ('open', 'covered', 'kept', 'withdrawn', 'expired')`,
    ),
  ],
);
