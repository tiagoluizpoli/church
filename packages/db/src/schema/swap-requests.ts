import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { church } from './church';
import { volunteer } from './core';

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
    // What undoing a cover puts back: the removed Assignment as it was and the
    // requester's last-told entry for it. Cleared when the cover is undone.
    coverRestore: jsonb('cover_restore'),
  },
  (table) => [
    // One open request per Assignment.
    uniqueIndex('swap_request_open_assignment_idx')
      .on(table.assignmentId)
      .where(sql`${table.status} = 'open'`),
    index('swap_request_assignment_idx').on(table.assignmentId),
    check(
      'swap_request_status_check',
      sql`${table.status} IN ('open', 'covered', 'kept', 'withdrawn', 'expired')`,
    ),
  ],
);
