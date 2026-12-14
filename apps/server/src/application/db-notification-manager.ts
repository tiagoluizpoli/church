import { NotFoundError } from '@lunalabs/building-blocks';
import type { IInboxPageRewording } from '../domain/contracts/application/notification-kind-registry';
import type {
  DbNotificationManagerDependencies,
  INotificationManager,
  ListMemberNotificationsInput,
  MarkMemberNotificationReadInput,
  MemberNotificationPage,
  NotificationMinistryOption,
} from '../domain/contracts/application/notification-manager';
import type { NotificationRepository } from '../domain/contracts/infrastructure/notification.repository';
import type { NotificationOwner } from '../domain/entities/notification';

export class DbNotificationManager implements INotificationManager {
  private readonly notificationRepository: NotificationRepository;
  private readonly notificationKinds: IInboxPageRewording<NotificationOwner>;
  private readonly defaultPageSize: number;

  constructor({
    notificationRepository,
    notificationKinds,
    defaultPageSize,
  }: DbNotificationManagerDependencies) {
    this.notificationRepository = notificationRepository;
    this.notificationKinds = notificationKinds;
    this.defaultPageSize = defaultPageSize;
  }

  async list({
    limit,
    ...input
  }: ListMemberNotificationsInput): Promise<MemberNotificationPage> {
    const { userId, churchId } = input;
    const [page, unreadCount] = await Promise.all([
      this.notificationRepository.list({
        ...input,
        limit: limit ?? this.defaultPageSize,
      }),
      this.notificationRepository.countUnread({ userId, churchId }),
    ]);
    const items = await this.notificationKinds.rewordInboxPage({
      owner: { userId, churchId },
      notices: page.items,
    });
    return { ...page, items, unreadCount };
  }

  listMinistryOptions(
    input: NotificationOwner,
  ): Promise<NotificationMinistryOption[]> {
    return this.notificationRepository.listMinistryOptions(input);
  }

  async markRead(input: MarkMemberNotificationReadInput): Promise<void> {
    if (!(await this.notificationRepository.markRead(input))) {
      throw new NotFoundError('Notification not found');
    }
  }

  async markAllRead(input: NotificationOwner): Promise<void> {
    await this.notificationRepository.markAllRead(input);
  }
}
