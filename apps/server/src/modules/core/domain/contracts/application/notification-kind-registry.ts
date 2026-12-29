import type {
  NotificationOwner as InboxAddress,
  KindLookupInput,
  NotificationKindDelivery,
  NotificationTemplateInput,
  OutboxKindLookup,
  EmailMessageHandler as PackageEmailMessageHandler,
  EmailRecipientAddress as PackageEmailRecipientAddress,
  PreparedMessageEmail as PackagePreparedMessageEmail,
} from '@lunalabs/notifications';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { Notification } from '../../entities/notification';
import type {
  NotificationPayload,
  NotificationRequestKind,
} from '../../notification-kinds';
import type {
  EmailLocale,
  EmailPayload,
  PreparedEmail,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export type {
  EmailMessageSubject,
  GoneEmailMessage,
  KindLookupInput,
  KindRefusal,
  LoadEmailMessageInput,
  LoadedKindFacts,
  LoadKindFactsInput,
} from '@lunalabs/notifications';

/**
 * The seam between the delivery mechanism (@lunalabs/notifications) and the
 * Modules that notify (spec #1537, decision 6). The drainer and the sinks
 * know no kind: each Module registers its kinds at the composition root, and
 * what a kind means (its facts, wording, links, locale) lives in its handler.
 */

/** A Church Member's email address, in the language they read. */
export interface EmailRecipientAddress
  extends PackageEmailRecipientAddress<EmailLocale> {
  /** The Church the email is about: its links name it. */
  churchId: ChurchId;
}

/**
 * One notification kind. Methods (not function properties) so a handler typed
 * by its own kind registers where any kind is expected.
 */
export interface NotificationKindHandler<
  TRecipient,
  TData = unknown,
  TFacts = unknown,
> extends NotificationKindDelivery<TRecipient, TData, TFacts> {
  kind: NotificationRequestKind;
  /** The email the email sink prepares from the frozen facts; absent for an inbox-only kind, so the email sink skips it. */
  email?(
    input: NotificationTemplateInput<TFacts, EmailRecipientAddress>,
  ): EmailPayload;
  /** The inbox notice; absent for an email-only kind, so the inbox skips it. */
  inbox?(
    input: NotificationTemplateInput<TFacts, InboxAddress>,
  ): NotificationPayload;
  /**
   * The recipient's inbox row was stored: in the same transaction, so a failure
   * undoes the row and the outbox tries again. A replay asks again, so it
   * must be safe to run twice.
   */
  onInboxStored?(input: InboxStoredInput): Promise<void>;
  /**
   * The kind's stored notices on a loaded inbox page as they read now, one
   * per notice in the same order; absent, they read as stored.
   */
  rewordInbox?(input: InboxPageInput<TRecipient>): Promise<Notification[]>;
  /**
   * Whether what each notice asks of its reader is still open, from the state
   * now: one answer per notice in the same order. Absent, the kind asks nothing.
   */
  needsAction?(input: InboxPageInput<TRecipient>): Promise<boolean[]>;
}

export interface InboxStoredInput {
  notification: Notification;
  /** When it was stored, by the app's clock. */
  at: Instant;
  tx: TransactionContext;
}

export interface InboxPageInput<TRecipient> {
  /** Whose inbox the page was listed from. */
  owner: TRecipient;
  /** The page's notices, all of the hook's kind or of every kind. */
  notices: Notification[];
}

/** A loaded inbox page as it reads now: each kind's notices reworded by its own hook. */
export interface IInboxPageRewording<TRecipient> {
  rewordInboxPage(input: InboxPageInput<TRecipient>): Promise<Notification[]>;
}

/** Which notices of a loaded inbox page still ask their reader for something. */
export interface IInboxPageActions<TRecipient> {
  listNeedingAction(
    input: InboxPageInput<TRecipient>,
  ): Promise<ReadonlySet<Notification['id']>>;
}

/** The email fixed before a direct message's first attempt, or why it never will be. */
export type PreparedMessageEmail = PackagePreparedMessageEmail<PreparedEmail>;

/** One direct email outbox message kind (an invitation), preparing a Church email. */
export type EmailMessageHandler<TMessage> = PackageEmailMessageHandler<
  TMessage,
  PreparedEmail,
  TransactionContext
>;

export interface NotificationKindRegistryInput<TRecipient, TMessage> {
  notificationKinds: NotificationKindHandler<TRecipient>[];
  emailMessageKinds: EmailMessageHandler<TMessage>[];
}

/** Every registered kind; a kind looked up but never registered is `undefined`. */
export interface INotificationKindRegistry<TRecipient, TMessage>
  extends IInboxPageRewording<TRecipient>,
    IInboxPageActions<TRecipient>,
    OutboxKindLookup<TRecipient, TMessage, PreparedEmail, TransactionContext> {
  notificationKind(
    input: KindLookupInput,
  ): NotificationKindHandler<TRecipient> | undefined;
  notificationKinds(): readonly NotificationKindHandler<TRecipient>[];
}
