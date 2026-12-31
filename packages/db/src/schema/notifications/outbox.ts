import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { church } from '../core/church';
import { outboxMessageKindEnum, outboxMessageStatusEnum } from './enums';
import type { NamedPersonEntry } from './named-people';

/**
 * The Invitation an outbox payload is about, whichever kind shaped it. Queries
 * use this exact expression so `outbox_message_invitation_subject_idx` serves them.
 */
export function outboxInvitationSubject(payload: AnyPgColumn) {
  return sql<string>`coalesce(${payload} ->> 'ministryInvitationId', ${payload} -> 'data' ->> 'ministryInvitationId', ${payload} ->> 'churchInvitationId')`;
}

/**
 * One general, Church-scoped outbox serving invitation emails and
 * Volunteer-Transfer notifications alike — one worker, one retry policy,
 * one place support looks. The payload references its subject by id and is
 * rendered once, before the first email attempt, and that prepared copy is
 * what every retry resends.
 */
export const outboxMessage = pgTable(
  'outbox_message',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    kind: outboxMessageKindEnum('kind').notNull(),
    payload: jsonb('payload').notNull(),
    status: outboxMessageStatusEnum('status').default('pending').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    scheduledFor: timestamp('scheduled_for', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    correlationId: text('correlation_id').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
    /** The operator's `email_delivery_mode` value as it was when the row was
     * written; null on rows written before it existed or while it was unset. */
    emailDeliveryMode: jsonb('email_delivery_mode'),
    /** Destinations ('mailpit' | 'resend') that confirmed this email; a retry
     * skips them. */
    emailConfirmedDestinations: jsonb('email_confirmed_destinations')
      .$type<string[]>()
      .default([])
      .notNull(),
    /** The exact prepared email, persisted before its first external attempt
     * and replayed unchanged on retry. Private server data. */
    emailRequest: jsonb('email_request'),
    emailIdempotencyKey: text('email_idempotency_key'),
    emailFirstAttemptAt: timestamp('email_first_attempt_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Confirmed provider receipt: a replay skips an already-delivered email. */
    emailDeliveredAt: timestamp('email_delivered_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Settled per-sink outcomes of a `notification` row (sink name →
     * delivered | skipped | failed); a whole-row retry skips settled sinks. */
    channelOutcomes: jsonb('channel_outcomes'),
    /** When the drainer last claimed the row; a stale `processing` row is reclaimed. */
    claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'date' }),
    /**
     * The current claim's own token, new on every claim and cleared when a
     * change hands the row back: a write under any other claim does nothing.
     */
    claimToken: uuid('claim_token'),
    /** Groups the held rows of one undoable action (UI: Desfazer): due at its
     * window's end, and removed while still pending when it is undone. Null
     * on every row that is not held. */
    undoKey: uuid('undo_key'),
    /** Who the message names and in which payload fields, written with the row; an
     * account deletion cleans those fields and its prepared email, and drops the entry. */
    namedPeople: jsonb('named_people')
      .$type<NamedPersonEntry[]>()
      .default([])
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('outbox_message_pending_due_idx')
      .on(table.scheduledFor)
      .where(sql`${table.status} = 'pending'`),
    // The drain's stale-claim branch; the pending index cannot serve its OR (#1487 P12).
    index('outbox_message_processing_claimed_idx')
      .on(table.claimedAt)
      .where(sql`${table.status} = 'processing'`),
    // Held rows only: an undo locks its key's rows whatever their status,
    // since one that already left pending refuses the undo.
    index('outbox_message_undo_key_idx')
      .on(table.undoKey)
      .where(sql`${table.undoKey} IS NOT NULL`),
    index('outbox_message_named_people_idx').using(
      'gin',
      table.namedPeople.op('jsonb_path_ops'),
    ),
    index('outbox_message_invitation_subject_idx').on(
      table.churchId,
      outboxInvitationSubject(table.payload),
    ),
  ],
);
