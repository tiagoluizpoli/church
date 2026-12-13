import { NotFoundError } from '@lunalabs/building-blocks';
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
  private readonly defaultPageSize: number;

  constructor({
    notificationRepository,
    defaultPageSize,
  }: DbNotificationManagerDependencies) {
    this.notificationRepository = notificationRepository;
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
    return { ...page, unreadCount };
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
