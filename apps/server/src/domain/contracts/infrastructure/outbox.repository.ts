import type { EmailDestination } from '@lunalabs/email';
import type { Instant } from '@lunalabs/time';
import type { ChurchId, UndoKey } from '../../branded-ids';
import type {
  NotificationDeliveryData,
  NotificationRequest,
} from '../../notification-kinds';
import type { PreparedEmail } from './email-sender';
import type { TransactionContext } from './transaction-context';
import type { ChurchRecipient } from '@/domain/contracts/application/church-notifications';

export type OutboxMessageKind =
  | 'invitation.chained'
  | 'invitation.church-bootstrap'
  | 'notification';

export const OUTBOX_MESSAGE_STATUS_OPTIONS = [
  'pending',
  'processing',
  'sent',
  'failed',
] as const;
export type OutboxMessageStatus =
  (typeof OUTBOX_MESSAGE_STATUS_OPTIONS)[number];

interface OutboxMessageBase {
  id: string;
  churchId: ChurchId;
  status: OutboxMessageStatus;
  attempts: number;
  scheduledFor: Date;
  lastError?: string;
  providerMessageId?: string;
  correlationId: string;
  sentAt?: Date;
  /** Present once the email was prepared, before its first external attempt. */
  emailDelivery?: OutboxEmailDelivery;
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
export interface OutboxEmailDelivery {
  email: PreparedEmail;
  idempotencyKey: string;
  firstAttemptAt: Instant;
  deliveredAt?: Instant;
  /** The raw `email_delivery_mode` frozen when the row was written. */
  frozenMode: unknown;
  /** Destinations that already confirmed this email. */
  confirmedDestinations: EmailDestination[];
}

/** The Church identity frozen when the row is queued. */
export interface OutboxChurchIdentity {
  churchLogoUrl: string | null;
  churchAccent: string | null;
  churchLocality?: string;
}

export interface ChainedInvitationOutboxPayload extends OutboxChurchIdentity {
  ministryInvitationId: string;
  churchInvitationId: string;
}

/** Mirrors the payload `mintChained` enqueues (db-ministry-invitation-manager.ts). */
export interface ChainedInvitationOutboxMessage extends OutboxMessageBase {
  kind: 'invitation.chained';
  payload: ChainedInvitationOutboxPayload;
}

export interface MinistryInvitationOutboxPayload {
  ministryInvitationId: string;
}

export interface ChurchBootstrapOutboxPayload extends OutboxChurchIdentity {
  churchInvitationId: string;
}

/** T1 for an admin Church offer, enqueued by the admin invite (Spec 15); never by provisioning. */
export interface ChurchBootstrapOutboxMessage extends OutboxMessageBase {
  kind: 'invitation.church-bootstrap';
  payload: ChurchBootstrapOutboxPayload;
}

/** One Notification to one recipient (ADR-0008), written by `notifications.enqueue`. */
export type NotificationOutboxPayload = NotificationRequest & {
  to: ChurchRecipient;
  /** Display facts frozen at the row's first resolution; retries reuse them. */
  facts?: NotificationDeliveryData;
};

export interface NotificationOutboxMessage extends OutboxMessageBase {
  kind: 'notification';
  payload: NotificationOutboxPayload;
  channelOutcomes: ChannelOutcomes;
}

export type OutboxMessage =
  | ChainedInvitationOutboxMessage
  | ChurchBootstrapOutboxMessage
  | NotificationOutboxMessage;

export interface ClaimPendingOutboxMessagesInput {
  limit: number;
  now: Date;
  /** A `processing` row claimed before this is stranded and is reclaimed. */
  staleBefore: Date;
  tx: TransactionContext;
}

export interface MarkOutboxMessageSentInput {
  id: string;
  providerMessageId?: string;
  sentAt: Date;
  /** A `notification` row's settled sinks, persisted with its completion. */
  channelOutcomes?: ChannelOutcomes;
  tx: TransactionContext;
}

export interface MarkOutboxMessageFailedInput {
  id: string;
  lastError: string;
  attempts: number;
  /** `pending` to retry later (with `scheduledFor` bumped), `failed` when terminal. */
  status: OutboxMessageStatus;
  scheduledFor?: Date;
  /** Settled sinks survive the retry or terminal failure of another sink. */
  channelOutcomes?: ChannelOutcomes;
  tx: TransactionContext;
}

export interface RecordOutboxEmailPreparedInput {
  id: string;
  email: PreparedEmail;
  idempotencyKey: string;
  firstAttemptAt: Instant;
  tx: TransactionContext;
}

export interface RecordOutboxEmailDeliveredInput {
  id: string;
  providerMessageId?: string;
  deliveredAt: Instant;
  tx: TransactionContext;
}

export interface RecordOutboxEmailDestinationConfirmedInput {
  id: string;
  destination: EmailDestination;
  tx: TransactionContext;
}

export interface RecordOutboxDeliveryFactsInput {
  id: string;
  facts: NotificationDeliveryData;
  tx: TransactionContext;
}

export interface EnqueueNotificationOutboxMessageInput {
  churchId: ChurchId;
  payload: NotificationOutboxPayload;
  correlationId: string;
  scheduledFor: Date;
  /** Groups the held rows of one undoable action; absent on unheld rows. */
  undoKey?: UndoKey;
  tx: TransactionContext;
}

export interface UndoKeyRowsInput {
  undoKey: UndoKey;
  tx: TransactionContext;
}

/** A held row as an undo sees it under its lock. */
export interface HeldOutboxRow {
  id: string;
  status: OutboxMessageStatus;
  scheduledFor: Date;
}

export interface FindOutboxEmailDeliveryInput {
  id: string;
  tx?: TransactionContext;
}

export interface DeleteSentOutboxMessagesInput {
  sentBefore: Date;
}

export interface FindLatestOutboxStatusForMinistryInvitationInput {
  churchId: ChurchId;
  ministryInvitationId: string;
  tx?: TransactionContext;
}

export interface OutboxRepository {
  /**
   * Claims up to `limit` due, pending rows (or stale `processing` ones, whose
   * replay is safe under the email idempotency key) via `FOR UPDATE SKIP LOCKED` and
   * transitions them to `processing`, all within the caller's transaction —
   * which the caller commits immediately after this call returns. The actual
   * send happens outside any open transaction (so a slow or hung EmailSender
   * call never holds a database connection), then `markSent`/`markFailed`
   * runs in a second, separate transaction. Concurrent workers never claim
   * the same row twice because the lock is held for the claim+transition
   * step, not the whole send attempt.
   */
  claimPending(
    input: ClaimPendingOutboxMessagesInput,
  ): Promise<OutboxMessage[]>;

  markSent(input: MarkOutboxMessageSentInput): Promise<void>;

  markFailed(input: MarkOutboxMessageFailedInput): Promise<void>;

  /** Persists the prepared email, key and first-attempt Instant — committed
   * before the provider is called, so a retry resends exactly this. Returns
   * the row's full email delivery state. */
  recordEmailPrepared(
    input: RecordOutboxEmailPreparedInput,
  ): Promise<OutboxEmailDelivery>;

  /** Adds one destination's confirmation; a retry skips it. */
  recordEmailDestinationConfirmed(
    input: RecordOutboxEmailDestinationConfirmedInput,
  ): Promise<void>;

  /** Freezes a `notification` row's resolved display facts into its payload. */
  recordDeliveryFacts(input: RecordOutboxDeliveryFactsInput): Promise<void>;

  /** Persists the provider's confirmed receipt for the email channel. */
  recordEmailDelivered(input: RecordOutboxEmailDeliveredInput): Promise<void>;

  /** Writes one `notification` row in the caller's transaction. */
  enqueueNotification(
    input: EnqueueNotificationOutboxMessageInput,
  ): Promise<void>;

  /**
   * Locks every row tagged with `undoKey`, whatever its status, in the
   * caller's transaction: a drain cannot claim them until it ends, and one
   * that already did shows here as no longer pending.
   */
  lockByUndoKey(input: UndoKeyRowsInput): Promise<HeldOutboxRow[]>;

  /**
   * Deletes rows sent before `sentBefore`, except those a `notification` row
   * points at and an Invitation's email rows (its delivery history).
   */
  deleteSentBefore(input: DeleteSentOutboxMessagesInput): Promise<void>;

  /** Deletes the still-pending rows tagged with `undoKey`. */
  deletePendingByUndoKey(input: UndoKeyRowsInput): Promise<void>;

  /** The email channel's persisted delivery state for a row, if prepared. */
  findEmailDelivery(
    input: FindOutboxEmailDeliveryInput,
  ): Promise<OutboxEmailDelivery | null>;

  /**
   * Reads the most recent outbox row's status for a Ministry Invitation.
   * There is no FK column — `payload` is jsonb — so this matches
   * structurally on the invitation id (top level for Transactional rows,
   * under `data` for `ministry_invitation` Notifications), scoped by Church. A
   * resend enqueues a second row for the same invitation, so "latest" is
   * ordered by `createdAt` descending; the minting API's response surfaces
   * this as the invitation's delivery status (spec #56 §6.4). Returns
   * `null` when no outbox row exists yet for that invitation.
   */
  findLatestStatusForMinistryInvitation(
    input: FindLatestOutboxStatusForMinistryInvitationInput,
  ): Promise<OutboxMessageStatus | null>;
}
