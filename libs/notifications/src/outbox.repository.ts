import type { DeliverableEmail, EmailDestination } from '@lunalabs/email';
import type { Instant } from '@lunalabs/time';

export const OUTBOX_MESSAGE_STATUS_OPTIONS = [
  'pending',
  'processing',
  'sent',
  'failed',
] as const;
export type OutboxMessageStatus =
  (typeof OUTBOX_MESSAGE_STATUS_OPTIONS)[number];

/** The kind of every Notification row; any other kind is a direct email message. */
export const NOTIFICATION_MESSAGE_KIND = 'notification';

export interface OutboxMessageBase<TEmail extends DeliverableEmail> {
  id: string;
  /**
   * This claim's own token. Every write of the claimed row carries it, and
   * does nothing once the claim is gone: reclaimed, or handed back by a
   * change that rewrote the row (spec #1545, R10).
   */
  claimToken: string;
  /** The scope (tenant) the row was queued in. */
  scopeId: string;
  status: OutboxMessageStatus;
  attempts: number;
  scheduledFor: Date;
  lastError?: string;
  providerMessageId?: string;
  correlationId: string;
  sentAt?: Date;
  /** Present once the email was prepared, before its first external attempt. */
  emailDelivery?: OutboxEmailDelivery<TEmail>;
}

/** A sink's outcome once it no longer needs an attempt. */
export type SettledChannelOutcome = 'delivered' | 'skipped' | 'failed';

/** Settled outcomes of a `notification` row, by sink name. */
export type ChannelOutcomes = Record<string, SettledChannelOutcome>;

/**
 * The email channel's durable delivery state for one row: the exact request
 * every attempt resends, the stable provider idempotency key, when the first
 * attempt began (bounding the provider's retention window) and, once the
 * provider confirmed it, the receipt Instant that suppresses a replay.
 */
export interface OutboxEmailDelivery<TEmail extends DeliverableEmail> {
  email: TEmail;
  idempotencyKey: string;
  firstAttemptAt: Instant;
  deliveredAt?: Instant;
  /** The raw email delivery mode frozen when the row was written. */
  frozenMode: unknown;
  /** Destinations that already confirmed this email. */
  confirmedDestinations: EmailDestination[];
}

/** One Notification to one recipient, as the row carries it. */
export interface NotificationOutboxPayload<TRecipient> {
  kind: string;
  data: unknown;
  to: TRecipient;
  /** Display facts frozen at the row's first resolution; retries reuse them. */
  facts?: unknown;
}

export interface NotificationOutboxMessage<
  TRecipient,
  TEmail extends DeliverableEmail,
  TPayload extends
    NotificationOutboxPayload<TRecipient> = NotificationOutboxPayload<TRecipient>,
> extends OutboxMessageBase<TEmail> {
  kind: typeof NOTIFICATION_MESSAGE_KIND;
  payload: TPayload;
  channelOutcomes: ChannelOutcomes;
}

/** A direct email message (an invitation), delivered outside the notification sinks. */
export interface EmailOutboxMessage<TEmail extends DeliverableEmail>
  extends OutboxMessageBase<TEmail> {
  kind: string;
  payload: unknown;
}

export type OutboxMessage<TRecipient, TEmail extends DeliverableEmail> =
  | NotificationOutboxMessage<TRecipient, TEmail>
  | EmailOutboxMessage<TEmail>;

export interface ClaimPendingOutboxMessagesInput<TTx> {
  limit: number;
  now: Date;
  /** A `processing` row claimed before this is stranded and is reclaimed. */
  staleBefore: Date;
  tx: TTx;
}

export interface MarkOutboxMessageSentInput<TTx> {
  id: string;
  /** The claim the write is made under. */
  claimToken: string;
  providerMessageId?: string;
  sentAt: Date;
  /** A `notification` row's settled sinks, persisted with its completion. */
  channelOutcomes?: ChannelOutcomes;
  tx: TTx;
}

export interface MarkOutboxMessageFailedInput<TTx> {
  id: string;
  /** The claim the write is made under. */
  claimToken: string;
  lastError: string;
  attempts: number;
  /** `pending` to retry later (with `scheduledFor` bumped), `failed` when terminal. */
  status: OutboxMessageStatus;
  scheduledFor?: Date;
  /** Settled sinks survive the retry or terminal failure of another sink. */
  channelOutcomes?: ChannelOutcomes;
  tx: TTx;
}

export interface RecordOutboxEmailPreparedInput<TTx, TEmail> {
  id: string;
  /** The claim the write is made under. */
  claimToken: string;
  email: TEmail;
  idempotencyKey: string;
  firstAttemptAt: Instant;
  tx: TTx;
}

export interface RecordOutboxEmailDeliveredInput<TTx> {
  id: string;
  providerMessageId?: string;
  deliveredAt: Instant;
  tx: TTx;
}

export interface RecordOutboxEmailDestinationConfirmedInput<TTx> {
  id: string;
  destination: EmailDestination;
  tx: TTx;
}

export interface RecordOutboxDeliveryFactsInput<TTx> {
  id: string;
  /** The claim the write is made under. */
  claimToken: string;
  /** Loaded by the row's own kind handler. */
  facts: unknown;
  tx: TTx;
}

export interface EnqueueNotificationOutboxMessageInput<TTx, TPayload> {
  scopeId: string;
  payload: TPayload;
  correlationId: string;
  scheduledFor: Date;
  /** Groups the held rows of one undoable action; absent on unheld rows. */
  undoKey?: string;
  /** The caller's own transaction: the row commits or rolls back with it. */
  tx: TTx;
}

export interface UndoKeyRowsInput<TTx> {
  undoKey: string;
  tx: TTx;
}

/** A held row as an undo sees it under its lock. */
export interface HeldOutboxRow {
  id: string;
  status: OutboxMessageStatus;
  scheduledFor: Date;
}

export interface FindOutboxEmailDeliveryInput<TTx> {
  id: string;
  tx?: TTx;
}

export interface DeleteSentOutboxMessagesInput {
  sentBefore: Date;
}

export interface EmptyFailedOutboxMessagesInput {
  /** Only rows whose last try was before this. */
  triedBefore: Date;
  /** How many rows one call empties at most. */
  limit: number;
  /** The Instant the emptied rows are marked with. */
  at: Instant;
}

export interface DeleteNotificationsOfKindsInput<TTx> {
  /** The scope whose rows go; every other scope's stay. */
  scopeId: string;
  /** The Notification kinds that go, whatever their status. */
  kinds: readonly string[];
  tx: TTx;
}

/** How many rows went from each table. */
export interface DeletedNotificationsOfKinds {
  outboxMessages: number;
  notifications: number;
}

/**
 * The outbox's storage, implemented by the app over its own tables. `TTx` is
 * the app's transaction, passed through unopened.
 */
export interface OutboxRepository<
  TTx,
  TMessage extends OutboxMessage<unknown, TEmail>,
  TEmail extends DeliverableEmail,
  TNotificationPayload = Extract<
    TMessage,
    { kind: typeof NOTIFICATION_MESSAGE_KIND }
  >['payload'],
> {
  /**
   * Claims up to `limit` due, pending rows (or stale `processing` ones, whose
   * replay is safe under the email idempotency key) via `FOR UPDATE SKIP LOCKED` and
   * transitions them to `processing`, all within the caller's transaction —
   * which the caller commits immediately after this call returns. The actual
   * send happens outside any open transaction (so a slow or hung email
   * provider never holds a database connection), then `markSent`/`markFailed`
   * runs in a second, separate transaction. Concurrent workers never claim
   * the same row twice because the lock is held for the claim+transition
   * step, not the whole send attempt.
   */
  claimPending(
    input: ClaimPendingOutboxMessagesInput<TTx>,
  ): Promise<TMessage[]>;

  /** False, and nothing written, once this claim no longer holds the row. */
  markSent(input: MarkOutboxMessageSentInput<TTx>): Promise<boolean>;

  /** False, and nothing written, once this claim no longer holds the row. */
  markFailed(input: MarkOutboxMessageFailedInput<TTx>): Promise<boolean>;

  /** Persists the prepared email, key and first-attempt Instant — committed
   * before the provider is called, so a retry resends exactly this. Returns
   * the row's full email delivery state. */
  recordEmailPrepared(
    input: RecordOutboxEmailPreparedInput<TTx, TEmail>,
  ): Promise<OutboxEmailDelivery<TEmail>>;

  /** Adds one destination's confirmation; a retry skips it. */
  recordEmailDestinationConfirmed(
    input: RecordOutboxEmailDestinationConfirmedInput<TTx>,
  ): Promise<void>;

  /** Freezes a `notification` row's resolved display facts into its payload. */
  recordDeliveryFacts(
    input: RecordOutboxDeliveryFactsInput<TTx>,
  ): Promise<void>;

  /** Persists the provider's confirmed receipt for the email channel. */
  recordEmailDelivered(
    input: RecordOutboxEmailDeliveredInput<TTx>,
  ): Promise<void>;

  /** Writes one `notification` row in the caller's transaction. */
  enqueueNotification(
    input: EnqueueNotificationOutboxMessageInput<TTx, TNotificationPayload>,
  ): Promise<void>;

  /**
   * Locks every row tagged with `undoKey`, whatever its status, in the
   * caller's transaction: a drain cannot claim them until it ends, and one
   * that already did shows here as no longer pending.
   */
  lockByUndoKey(input: UndoKeyRowsInput<TTx>): Promise<HeldOutboxRow[]>;

  /**
   * Deletes rows sent before `sentBefore`, except those an inbox Notification
   * points at and the rows the app keeps as delivery history.
   */
  deleteSentBefore(input: DeleteSentOutboxMessagesInput): Promise<void>;

  /**
   * Empties up to `limit` rows that failed for good and were last tried before
   * `triedBefore`: the address, the prepared email and the message data go;
   * the status, the kind, the outcomes, the ids the app still reads and the
   * kind of failure stay. An emptied row is marked, and never claimed again.
   */
  emptyFailedBefore(input: EmptyFailedOutboxMessagesInput): Promise<void>;

  /** Deletes the still-pending rows tagged with `undoKey`. */
  deletePendingByUndoKey(input: UndoKeyRowsInput<TTx>): Promise<void>;

  /**
   * Deletes a scope's `notification` rows of these kinds, pending, sent or
   * failed, then the inbox Notifications of these kinds in that scope, in the
   * caller's transaction. The outbox rows go first: an inbox insert in flight
   * holds a share lock on its source row, so the delete waits for it, and the
   * Notification it stored is then seen and deleted too.
   */
  deleteNotificationsOfKinds(
    input: DeleteNotificationsOfKindsInput<TTx>,
  ): Promise<DeletedNotificationsOfKinds>;

  /** The rows `deleteNotificationsOfKinds` would delete now; it writes nothing. */
  countNotificationsOfKinds(
    input: DeleteNotificationsOfKindsInput<TTx>,
  ): Promise<DeletedNotificationsOfKinds>;

  /** The email channel's persisted delivery state for a row, if prepared. */
  findEmailDelivery(
    input: FindOutboxEmailDeliveryInput<TTx>,
  ): Promise<OutboxEmailDelivery<TEmail> | null>;
}
