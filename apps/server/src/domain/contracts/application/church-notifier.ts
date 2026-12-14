import type { AppConfig } from '@church/app-config';
import type {
  NotificationDeliveryData,
  NotificationRequestKind,
} from '../../notification-kinds';
import type { ChurchRecipient } from './church-notifications';
import type { IEmailNotificationSink } from './email-notification-sink';
import type { IInboxNotificationSink } from './inbox-notification-sink';
import type { NotificationKindHandler } from './notification-kind-registry';
import type { INotifier, NotificationTemplate } from './notifier';
import type { OutboxKindRegistry } from './outbox-drainer';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { EmailSender } from '@/domain/contracts/infrastructure/email-sender';
import type { NotificationRepository } from '@/domain/contracts/infrastructure/notification.repository';
import type { OutboxRepository } from '@/domain/contracts/infrastructure/outbox.repository';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';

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
  emailSink: IEmailNotificationSink;
  inboxSink: IInboxNotificationSink;
  kinds: OutboxKindRegistry;
}
