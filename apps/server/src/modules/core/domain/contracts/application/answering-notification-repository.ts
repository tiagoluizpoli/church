import type {
  KindLookupInput,
  NotificationKindHandler,
} from './notification-kind-registry';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { NotificationRepository } from '@/modules/core/domain/contracts/infrastructure/notification.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The kinds' answers to a stored inbox row, looked up by kind. */
export interface InboxStoredKinds {
  notificationKind(
    input: KindLookupInput,
  ): NotificationKindHandler<ChurchRecipient> | undefined;
}

export interface AnsweringNotificationRepositoryDependencies {
  notificationRepository: NotificationRepository;
  unitOfWork: UnitOfWork;
  kinds: InboxStoredKinds;
}
