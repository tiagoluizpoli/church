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
  /**
   * True reads the facts again on every attempt, a prepared email's replay
   * included, and freezes them anew: a retry then says what is true by then,
   * or skips a row that is `gone` by then. What a channel already delivered
   * and an email already prepared stay as they are. Absent: a retry reuses the
   * facts of the first attempt.
   */
  rereadsFacts?: boolean;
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

export interface SettleGoneEmailInput<TTx> {
  /** The transaction that settles the row. */
  tx: TTx;
}

/** A direct email message nobody needs any more: settled unsent, not a failure. */
export interface GoneEmailMessage<TTx> {
  status: 'gone';
  /**
   * What takes its place, written in the transaction that settles the row, so
   * neither happens without the other. Not asked when this claim lost the row
   * or its email was already delivered.
   */
  settle?(input: SettleGoneEmailInput<TTx>): Promise<void>;
}

export interface LoadEmailMessageInput<TMessage> {
  message: TMessage;
}

/** One direct email outbox message kind (an invitation), outside the notification sinks. */
export interface EmailMessageHandler<
  TMessage,
  TEmail extends DeliverableEmail,
  TTx = unknown,
> {
  kind: string;
  /**
   * Reads the message's subject before every attempt, a saved email's replay
   * included; a refusal fails the message for good, `gone` settles it unsent.
   */
  load(
    input: LoadEmailMessageInput<TMessage>,
  ): Promise<EmailMessageSubject<TEmail> | GoneEmailMessage<TTx> | KindRefusal>;
}

export interface KindLookupInput {
  kind: string;
}

/** The registered kinds; a kind looked up but never registered is `undefined`. */
export interface OutboxKindLookup<
  TRecipient,
  TMessage,
  TEmail extends DeliverableEmail,
  TTx = unknown,
> {
  notificationKind(
    input: KindLookupInput,
  ): NotificationKindDelivery<TRecipient> | undefined;
  emailMessageKind(
    input: KindLookupInput,
  ): EmailMessageHandler<TMessage, TEmail, TTx> | undefined;
}
