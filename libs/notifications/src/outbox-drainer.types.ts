import type { DeliverableEmail, EmailTransport } from '@lunalabs/email';
import type { Instant } from '@lunalabs/time';
import type { INotifier } from './notifier.types';
import type { ErrorReporter, TraceReader, UnitOfWork } from './observability';
import type {
  EmailOutboxMessage,
  NotificationOutboxMessage,
  OutboxEmailDelivery,
  OutboxMessage,
  OutboxRepository,
} from './outbox.repository';
import type { OutboxKindLookup } from './outbox-kinds';
import type { OutboxRetryPolicy } from './outbox-retry-policy.types';

export interface DrainOnceInput {
  limit: number;
}

export interface DrainOnceResult {
  claimed: number;
  sent: number;
  failed: number;
}

export interface IOutboxDrainer {
  /** Claims due outbox rows and attempts delivery for each, once. */
  drainOnce(input: DrainOnceInput): Promise<DrainOnceResult>;
}

/** How the drainer retries, reclaims and prunes rows. */
export interface OutboxDeliveryPolicy extends OutboxRetryPolicy {
  /** A row left `processing` this long is considered stranded and retried. */
  processingLeaseMs: number;
  /** An email attempt at or past this age since its first attempt fails for good. */
  emailIdempotencyRetentionMs: number;
  /** How long a sent row is kept. */
  sentRetentionMs: number;
}

export interface OutboxDrainerDependencies<
  TTx,
  TRecipient,
  TEmail extends DeliverableEmail,
> {
  policy: OutboxDeliveryPolicy;
  outboxRepository: OutboxRepository<
    TTx,
    OutboxMessage<TRecipient, TEmail>,
    TEmail
  >;
  /** The kinds the drainer looks up; it knows none of them itself. */
  kinds: OutboxKindLookup<
    TRecipient,
    OutboxMessage<TRecipient, TEmail>,
    TEmail
  >;
  emailTransport: EmailTransport<TEmail>;
  notifier: INotifier<TRecipient, string, unknown>;
  unitOfWork: UnitOfWork<TTx>;
  errorReporter: ErrorReporter;
  tracing: TraceReader;
}

export interface ReportFailureInput<TMessage> {
  message: TMessage;
}

export interface PruneSentInput {
  at: Instant;
}

export interface ProcessOneInput<TMessage> {
  message: TMessage;
}

export interface ProcessEmailMessageInput<TEmail extends DeliverableEmail> {
  message: EmailOutboxMessage<TEmail>;
}

export interface ProcessNotificationMessageInput<
  TRecipient,
  TEmail extends DeliverableEmail,
> {
  message: NotificationOutboxMessage<TRecipient, TEmail>;
}

export interface PrepareAndDeliverInput<TMessage, TEmail> {
  message: TMessage;
  email: TEmail;
}

export interface DeliverEmailInput<TMessage, TEmail extends DeliverableEmail> {
  message: TMessage;
  delivery: OutboxEmailDelivery<TEmail>;
}

export interface SkipDeliveryInput<TMessage> {
  message: TMessage;
  why: string;
}

export interface MarkSentInput<TMessage> {
  message: TMessage;
}

export interface EmailIdempotencyKeyForInput {
  message: { id: string };
}

export interface RetryOrFailInput<TMessage> {
  message: TMessage;
  reason: string;
  retryable: boolean;
}

export interface FailTerminallyInput<TMessage> {
  message: TMessage;
  reason: string;
  attempts?: number;
}
