import type { IInboxNotificationManager } from '@lunalabs/notifications';
import type {
  DbNotificationManagerDependencies,
  INotificationManager,
  ListMemberNotificationsInput,
  MarkMemberNotificationReadInput,
  MemberNotificationPage,
  NotificationMinistryOption,
} from '../domain/contracts/application/notification-manager';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { NotificationOwner } from '../domain/entities/notification';
import type {
  InboxKinds,
  NotificationPayload,
} from '../domain/notification-kinds';

/**
 * A Church Member's inbox: the package's inbox addressed by User (recipient)
 * and Church (scope), with the Church's filters, wording and Ministry options.
 */
export class DbNotificationManager implements INotificationManager {
  private readonly inbox: IInboxNotificationManager<NotificationPayload>;
  private readonly notificationKinds: DbNotificationManagerDependencies['notificationKinds'];
  private readonly inboxKinds: InboxKinds;
  private readonly churchRepository: ChurchRepository;
  private readonly ministryRepository: MinistryRepository;

  constructor({
    inbox,
    notificationKinds,
    inboxKinds,
    churchRepository,
    ministryRepository,
  }: DbNotificationManagerDependencies) {
    this.inbox = inbox;
    this.notificationKinds = notificationKinds;
    this.inboxKinds = inboxKinds;
    this.churchRepository = churchRepository;
    this.ministryRepository = ministryRepository;
  }

  async list({
    userId,
    churchId,
    category,
    ministryId,
    from,
    to,
    ...input
  }: ListMemberNotificationsInput): Promise<MemberNotificationPage> {
    // The days are Church-local: only a dated filter needs the Church Timezone.
    const timeZone =
      from || to
        ? (await this.churchRepository.getById({ id: churchId })).timezone
        : undefined;
    const page = await this.inbox.list({
      ...input,
      recipientId: userId,
      scopeId: churchId,
      kinds: category ? this.inboxKinds.kindsIn({ category }) : undefined,
      tag: ministryId,
      from,
      to,
      timeZone,
    });
    const loaded = { owner: { userId, churchId }, notices: page.items };
    const [items, needingAction] = await Promise.all([
      this.notificationKinds.rewordInboxPage(loaded),
      this.notificationKinds.listNeedingAction(loaded),
    ]);
    return { ...page, items, needingAction };
  }

  listMinistryOptions(
    input: NotificationOwner,
  ): Promise<NotificationMinistryOption[]> {
    return this.ministryRepository.listNamedInNotifications(input);
  }

  async markRead({
    userId,
    churchId,
    notificationId,
  }: MarkMemberNotificationReadInput): Promise<void> {
    await this.inbox.markRead({
      recipientId: userId,
      scopeId: churchId,
      notificationId,
    });
  }

  async markAllRead({ userId, churchId }: NotificationOwner): Promise<void> {
    await this.inbox.markAllRead({ recipientId: userId, scopeId: churchId });
  }
}
