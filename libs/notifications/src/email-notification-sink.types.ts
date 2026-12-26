import type { DeliverableEmail, EmailTransport } from '@lunalabs/email';
import type { NotificationSink } from './notifier.types';
import type { UnitOfWork } from './observability';
import type { OutboxRepository } from './outbox.repository';

/** A recipient's email address, in the language they read. */
export interface EmailRecipientAddress<TLocale> {
  email: string;
  /** First word of the recipient's name; empty when they have none. */
  firstName: string;
  locale: TLocale;
}

export interface PrepareNotificationEmailInput<TContent, TLocale> {
  payload: TContent;
  locale: TLocale;
}

/** Renders a notice's email content into the exact request, and delivers it. */
export interface NotificationEmailSender<
  TContent,
  TLocale,
  TEmail extends DeliverableEmail,
> extends EmailTransport<TEmail> {
  prepare(input: PrepareNotificationEmailInput<TContent, TLocale>): TEmail;
}

export interface EmailNotificationSinkDependencies<
  TTx,
  TContent,
  TLocale,
  TEmail extends DeliverableEmail,
> {
  emailSender: NotificationEmailSender<TContent, TLocale, TEmail>;
  outboxRepository: Pick<
    OutboxRepository<TTx, never, TEmail>,
    | 'findEmailDelivery'
    | 'recordEmailPrepared'
    | 'recordEmailDelivered'
    | 'recordEmailDestinationConfirmed'
  >;
  unitOfWork: UnitOfWork<TTx>;
  emailIdempotencyRetentionMs: number;
}

export interface PrepareInput<TContent, TLocale> {
  deliveryId: string;
  claimToken: string;
  payload: TContent;
  address: EmailRecipientAddress<TLocale>;
}

export interface IEmailNotificationSink<TRecipient, TContent, TLocale>
  extends NotificationSink<
    TRecipient,
    EmailRecipientAddress<TLocale>,
    TContent
  > {}
