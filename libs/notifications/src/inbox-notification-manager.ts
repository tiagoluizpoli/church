import { NotFoundError } from '@lunalabs/building-blocks';
import type {
  IInboxNotificationManager,
  InboxNotificationManagerDependencies,
  InboxPage,
  ListInboxInput,
  MarkInboxNotificationReadInput,
} from './inbox-notification-manager.types';
import type {
  NotificationOwner,
  NotificationPayloadShape,
} from './notification';
import type { NotificationRepository } from './notification.repository';

export class InboxNotificationManager<
  TPayload extends NotificationPayloadShape,
  TTx,
> implements IInboxNotificationManager<TPayload>
{
  private readonly notificationRepository: NotificationRepository<
    TPayload,
    TTx
  >;
  private readonly defaultPageSize: number;

  constructor({
    notificationRepository,
    defaultPageSize,
  }: InboxNotificationManagerDependencies<TPayload, TTx>) {
    this.notificationRepository = notificationRepository;
    this.defaultPageSize = defaultPageSize;
  }

  async list({
    limit,
    ...input
  }: ListInboxInput): Promise<InboxPage<TPayload>> {
    const { recipientId, scopeId } = input;
    const [page, unreadCount] = await Promise.all([
      this.notificationRepository.list({
        ...input,
        limit: limit ?? this.defaultPageSize,
      }),
      this.notificationRepository.countUnread({ recipientId, scopeId }),
    ]);
    return { ...page, unreadCount };
  }

  async markRead(input: MarkInboxNotificationReadInput): Promise<void> {
    if (!(await this.notificationRepository.markRead(input))) {
      throw new NotFoundError('Notification not found');
    }
  }

  async markAllRead(input: NotificationOwner): Promise<void> {
    await this.notificationRepository.markAllRead(input);
  }
}
