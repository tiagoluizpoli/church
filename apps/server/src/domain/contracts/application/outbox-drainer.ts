import type { AppConfig } from '@church/app-config';
import type { EmailTransport } from '@lunalabs/email';
import type { Instant } from '@lunalabs/time';
import type { ChurchRecipient } from './church-notifications';
import type { ChurchNotifier } from './church-notifier';
import type { INotificationKindRegistry } from './notification-kind-registry';
import type { PreparedEmail } from '@/domain/contracts/infrastructure/email-sender';
import type { ErrorReporter } from '@/domain/contracts/infrastructure/error-reporter';
import type {
  ChainedInvitationOutboxMessage,
  ChurchBootstrapOutboxMessage,
  NotificationOutboxMessage,
  OutboxEmailDelivery,
  OutboxMessage,
  OutboxRepository,
} from '@/domain/contracts/infrastructure/outbox.repository';
import type { Tracing } from '@/domain/contracts/infrastructure/tracing';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';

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

/** The kinds the drainer looks up; it knows none of them itself. */
export type OutboxKindRegistry = INotificationKindRegistry<
  ChurchRecipient,
  OutboxMessage
>;

export interface DbOutboxDrainerDependencies {
  config: AppConfig;
  outboxRepository: OutboxRepository;
  kinds: OutboxKindRegistry;
  emailTransport: EmailTransport<PreparedEmail>;
  notifier: ChurchNotifier;
  unitOfWork: UnitOfWork;
  errorReporter: ErrorReporter;
  tracing: Tracing;
}

export interface ReportFailureInput {
  message: OutboxMessage;
}

export interface PruneSentInput {
  at: Instant;
}

export interface ProcessOneInput {
  message: OutboxMessage;
}

export interface ProcessEmailMessageInput {
  message: ChainedInvitationOutboxMessage | ChurchBootstrapOutboxMessage;
}

export interface ProcessNotificationMessageInput {
  message: NotificationOutboxMessage;
}

export interface PrepareAndDeliverInput {
  message: OutboxMessage;
  email: PreparedEmail;
}

export interface DeliverEmailInput {
  message: OutboxMessage;
  delivery: OutboxEmailDelivery;
}

export interface SkipDeliveryInput {
  message: NotificationOutboxMessage;
  why: string;
}

export interface MarkSentInput {
  message: OutboxMessage;
}

export interface EmailIdempotencyKeyForInput {
  message: OutboxMessage;
}

export interface RetryOrFailInput {
  message: OutboxMessage;
  reason: string;
  retryable: boolean;
}

export interface FailTerminallyInput {
  message: OutboxMessage;
  reason: string;
  attempts?: number;
}
