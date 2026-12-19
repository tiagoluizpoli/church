import type { DeliverableEmail } from '@lunalabs/email';
import type { z } from 'zod';

/**
 * What the drainer looks up per kind. The
 * drainer knows no kind: the app registers each kind's handler, and what a
 * kind means (its facts, wording, links, locale) lives there.
 */

/** A handler's verdict that its message must never be sent: it fails for good with this reason. */
export interface KindRefusal {
  status: 'refused';
  reason: string;
}

/**
 * The display facts read at first delivery. `gone` skips the row (its subject
 * no longer exists); a refusal fails it for good.
 */
export type LoadedKindFacts<TFacts> =
  | { status: 'loaded'; facts: TFacts }
  | { status: 'gone' }
  | KindRefusal;

/** The email fixed before a direct message's first attempt, or why it never will be. */
export type PreparedMessageEmail<TEmail extends DeliverableEmail> =
  | { status: 'prepared'; email: TEmail }
  | KindRefusal;

export interface IsStillWantedInput<TRecipient> {
  /** The recipient, which carries the scope the row was queued in. */
  to: TRecipient;
}

export interface LoadKindFactsInput<TRecipient, TData> {
  /** The recipient, which carries the scope the row was queued in. */
  to: TRecipient;
  /** The row's data, already parsed by the kind's `dataSchema`. */
  data: TData;
}

/**
 * How one notification kind is delivered. Methods (not function properties)
 * so a handler typed by its own kind registers where any kind is expected.
 */
export interface NotificationKindDelivery<
  TRecipient,
  TData = unknown,
  TFacts = unknown,
> {
  kind: string;
  /** What the outbox row carries; a row that fails it is refused. */
  dataSchema: z.ZodType<TData>;
  /** What frozen facts must hold to render; frozen facts that fail it are skipped. */
  factsSchema: z.ZodType;
  /**
   * Is this still wanted for this recipient? Asked on every delivery attempt,
   * before anything is read or sent: a "no" skips the row for good, and what a
   * channel already delivered stays. Absent: always wanted.
   */
  isStillWanted?(input: IsStillWantedInput<TRecipient>): Promise<boolean>;
  /** The display facts, read at first delivery and frozen on the row. */
  loadFacts(
    input: LoadKindFactsInput<TRecipient, TData>,
  ): Promise<LoadedKindFacts<TFacts>>;
}

/** A direct email message whose subject still allows sending. */
export interface EmailMessageSubject<TEmail extends DeliverableEmail> {
  status: 'ready';
  /** The email fixed before the first attempt, from the subject just read. */
  prepare(): Promise<PreparedMessageEmail<TEmail>>;
}

export interface LoadEmailMessageInput<TMessage> {
  message: TMessage;
}

/** One direct email outbox message kind (an invitation), outside the notification sinks. */
export interface EmailMessageHandler<
  TMessage,
  TEmail extends DeliverableEmail,
> {
  kind: string;
  /**
   * Reads the message's subject before every attempt, a saved email's replay
   * included; a refusal fails the message for good.
   */
  load(
    input: LoadEmailMessageInput<TMessage>,
  ): Promise<EmailMessageSubject<TEmail> | KindRefusal>;
}

export interface KindLookupInput {
  kind: string;
}

/** The registered kinds; a kind looked up but never registered is `undefined`. */
export interface OutboxKindLookup<
  TRecipient,
  TMessage,
  TEmail extends DeliverableEmail,
> {
  notificationKind(
    input: KindLookupInput,
  ): NotificationKindDelivery<TRecipient> | undefined;
  emailMessageKind(
    input: KindLookupInput,
  ): EmailMessageHandler<TMessage, TEmail> | undefined;
}
