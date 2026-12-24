import { now } from '@lunalabs/time';
import type {
  AnsweringNotificationRepositoryDependencies,
  InboxStoredKinds,
} from '../domain/contracts/application/answering-notification-repository';
import type {
  CreateNotificationInput,
  NotificationRepository,
} from '../domain/contracts/infrastructure/notification.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * The inbox's storage as the inbox sink writes it: a kind that answers a
 * stored row (`onInboxStored`) gets its answer in the row's own transaction,
 * so the row and the answer commit together or not at all. A replay returns
 * the stored row and asks again: every answer is safe to run twice.
 */
export class AnsweringNotificationRepository implements NotificationRepository {
  private readonly notificationRepository: NotificationRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly kinds: InboxStoredKinds;

  constructor({
    notificationRepository,
    unitOfWork,
    kinds,
  }: AnsweringNotificationRepositoryDependencies) {
    this.notificationRepository = notificationRepository;
    this.unitOfWork = unitOfWork;
    this.kinds = kinds;
  }

  create(input: CreateNotificationInput) {
    const handler = this.kinds.notificationKind({ kind: input.payload.kind });
    if (!handler?.onInboxStored)
      return this.notificationRepository.create(input);
    return this.unitOfWork.run(async (tx) => {
      const notification = await this.notificationRepository.create({
        ...input,
        tx,
      });
      await handler.onInboxStored?.({ notification, at: now(), tx });
      return notification;
    });
  }

  list: NotificationRepository['list'] = (input) =>
    this.notificationRepository.list(input);

  countUnread: NotificationRepository['countUnread'] = (input) =>
    this.notificationRepository.countUnread(input);

  markRead: NotificationRepository['markRead'] = (input) =>
    this.notificationRepository.markRead(input);

  markAllRead: NotificationRepository['markAllRead'] = (input) =>
    this.notificationRepository.markAllRead(input);
}
