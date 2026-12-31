import type { AppConfig } from '@church/app-config';
import type {
  IEmailNotificationSink,
  IInboxNotificationSink,
  INotifier,
  NotificationTemplate,
} from '@lunalabs/notifications';
import type {
  NotificationDeliveryData,
  NotificationPayload,
  NotificationRequestKind,
} from '../../notification-kinds';
import type { ChurchRecipient } from './church-notifications';
import type {
  INotificationKindRegistry,
  NotificationKindHandler,
} from './notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type {
  EmailLocale,
  EmailPayload,
  EmailSender,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { NotificationRepository } from '@/modules/core/domain/contracts/infrastructure/notification.repository';
import type {
  OutboxMessage,
  OutboxRepository,
} from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The kinds the drainer and the sinks look up; they know none of them themselves. */
export type OutboxKindRegistry = INotificationKindRegistry<
  ChurchRecipient,
  OutboxMessage
>;

/** The Church's email sink: a member's address, a Church email payload. */
export type ChurchEmailNotificationSink = IEmailNotificationSink<
  ChurchRecipient,
  EmailPayload,
  EmailLocale
>;

/** The Church's inbox sink, writing Church notices. */
export type ChurchInboxNotificationSink = IInboxNotificationSink<
  ChurchRecipient,
  NotificationPayload
>;

/** The Notifier with the Church's recipient, kinds and delivery facts fixed. */
export type ChurchNotifier = INotifier<
  ChurchRecipient,
  NotificationRequestKind,
  NotificationDeliveryData
>;

export interface SinkTemplateRenderInput {
  handler: NotificationKindHandler<ChurchRecipient>;
}

export interface SinkTemplatesInput<TAddress, TContent> {
  kinds: OutboxKindRegistry;
  /** The handler's template on this channel; `undefined` when the kind skips it. */
  render: (
    input: SinkTemplateRenderInput,
  ) =>
    | NotificationTemplate<NotificationDeliveryData, TAddress, TContent>
    | undefined;
}

export interface BuildChurchNotifierInput {
  config: AppConfig;
  churchRepository: ChurchRepository;
  notificationRepository: NotificationRepository;
  outboxRepository: OutboxRepository;
  emailSender: EmailSender;
  unitOfWork: UnitOfWork;
  kinds: OutboxKindRegistry;
}

export interface RegisterChurchSinksInput {
  config: AppConfig;
  churchRepository: ChurchRepository;
  emailSink: ChurchEmailNotificationSink;
  inboxSink: ChurchInboxNotificationSink;
  kinds: OutboxKindRegistry;
}
