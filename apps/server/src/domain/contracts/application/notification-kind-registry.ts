import type { z } from 'zod';
import type { Notification } from '../../entities/notification';
import type {
  NotificationPayload,
  NotificationRequestKind,
} from '../../notification-kinds';
import type { EmailRecipientAddress } from './email-notification-sink';
import type { NotificationTemplateInput } from './notifier';
import type {
  EmailPayload,
  PreparedEmail,
} from '@/domain/contracts/infrastructure/email-sender';

/**
 * The seam between the delivery mechanism and the Modules that notify
 * (spec #1537, decision 6). The drainer and the sinks know no kind: each
 * Module registers its kinds at the composition root, and what a kind means
 * (its facts, wording, links, locale) lives in its handler.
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
export type PreparedMessageEmail =
  | { status: 'prepared'; email: PreparedEmail }
  | KindRefusal;

export interface LoadKindFactsInput<TRecipient, TData> {
  /** The recipient, which carries the scope the row was queued in. */
  to: TRecipient;
  /** The row's data, already parsed by the kind's `dataSchema`. */
  data: TData;
}

/**
 * One notification kind. Methods (not function properties) so a handler typed
 * by its own kind registers where any kind is expected.
 */
export interface NotificationKindHandler<
  TRecipient,
  TData = unknown,
  TFacts = unknown,
> {
  kind: NotificationRequestKind;
  /** What the outbox row carries; a row that fails it is refused. */
  dataSchema: z.ZodType<TData>;
  /** What frozen facts must hold to render; frozen facts that fail it are skipped. */
  factsSchema: z.ZodType;
  /** The display facts, read at first delivery and frozen on the row. */
  loadFacts(
    input: LoadKindFactsInput<TRecipient, TData>,
  ): Promise<LoadedKindFacts<TFacts>>;
  /** The email the email sink prepares from the frozen facts. */
  email(
    input: NotificationTemplateInput<TFacts, EmailRecipientAddress>,
  ): EmailPayload;
  /** The inbox notice; absent for an email-only kind, so the inbox skips it. */
  inbox?(
    input: NotificationTemplateInput<TFacts, TRecipient>,
  ): NotificationPayload;
  /**
   * The kind's stored notices on a loaded inbox page as they read now, one
   * per notice in the same order; absent, they read as stored.
   */
  rewordInbox?(input: RewordInboxInput<TRecipient>): Promise<Notification[]>;
}

export interface RewordInboxInput<TRecipient> {
  /** Whose inbox the page was listed from. */
  owner: TRecipient;
  /** The page's notices, all of the hook's kind or of every kind. */
  notices: Notification[];
}

/** A loaded inbox page as it reads now: each kind's notices reworded by its own hook. */
export interface IInboxPageRewording<TRecipient> {
  rewordInboxPage(input: RewordInboxInput<TRecipient>): Promise<Notification[]>;
}

/** A direct email message whose subject still allows sending. */
export interface EmailMessageSubject {
  status: 'ready';
  /** The email fixed before the first attempt, from the subject just read. */
  prepare(): Promise<PreparedMessageEmail>;
}

export interface LoadEmailMessageInput<TMessage> {
  message: TMessage;
}

/** One direct email outbox message kind (an invitation), outside the notification sinks. */
export interface EmailMessageHandler<TMessage> {
  kind: string;
  /**
   * Reads the message's subject before every attempt, a saved email's replay
   * included; a refusal fails the message for good.
   */
  load(
    input: LoadEmailMessageInput<TMessage>,
  ): Promise<EmailMessageSubject | KindRefusal>;
}

export interface KindLookupInput {
  kind: string;
}

export interface NotificationKindRegistryInput<TRecipient, TMessage> {
  notificationKinds: NotificationKindHandler<TRecipient>[];
  emailMessageKinds: EmailMessageHandler<TMessage>[];
}

/** Every registered kind; a kind looked up but never registered is `undefined`. */
export interface INotificationKindRegistry<TRecipient, TMessage>
  extends IInboxPageRewording<TRecipient> {
  notificationKind(
    input: KindLookupInput,
  ): NotificationKindHandler<TRecipient> | undefined;
  notificationKinds(): readonly NotificationKindHandler<TRecipient>[];
  emailMessageKind(
    input: KindLookupInput,
  ): EmailMessageHandler<TMessage> | undefined;
}
