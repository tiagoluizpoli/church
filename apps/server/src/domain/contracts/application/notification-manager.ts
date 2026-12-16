import type { IInboxNotificationManager } from '@lunalabs/notifications';
import type { CalendarDay } from '@lunalabs/time';
import type { NotificationId } from '../../branded-ids';
import type {
  Notification,
  NotificationOwner,
} from '../../entities/notification';
import type { InboxKinds, NotificationPayload } from '../../notification-kinds';
import type { IInboxPageRewording } from './notification-kind-registry';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';

/** Narrows the list; each filter left out keeps every row. */
export interface NotificationListFilters {
  /** Only rows with no read Instant. */
  unread?: boolean;
  /** Only the kinds filed under this category. */
  category?: string;
  /** Only rows naming this Ministry, among others or alone. */
  ministryId?: string;
  /** Church-local calendar days, inclusive, matched against when the row was created. */
  from?: CalendarDay;
  to?: CalendarDay;
}

export interface ListMemberNotificationsInput
  extends NotificationOwner,
    NotificationListFilters {
  cursor?: string;
  limit?: number;
}

/** A Ministry the Ministry filter offers, by its current name. */
export interface NotificationMinistryOption {
  id: string;
  name: string;
}

export interface MemberNotificationPage {
  items: Notification[];
  /** Opaque cursor for the next page; absent on the last one. */
  nextCursor?: string;
  /** Unread rows in the whole inbox, not only the loaded pages. */
  unreadCount: number;
}

export interface MarkMemberNotificationReadInput extends NotificationOwner {
  notificationId: NotificationId;
}

/** A member's own inbox. The owner always comes from the session, never the request. */
export interface INotificationManager {
  /** Filters narrow the items only; `unreadCount` stays the whole inbox. */
  list(input: ListMemberNotificationsInput): Promise<MemberNotificationPage>;
  /** The Ministries the owner's rows name, by current name then id. */
  listMinistryOptions(
    input: NotificationOwner,
  ): Promise<NotificationMinistryOption[]>;
  /** Throws NotFoundError for a missing, foreign-User or foreign-Church Notification alike. */
  markRead(input: MarkMemberNotificationReadInput): Promise<void>;
  markAllRead(input: NotificationOwner): Promise<void>;
}

export interface DbNotificationManagerDependencies {
  /** The package's inbox, addressed by recipient and scope. */
  inbox: IInboxNotificationManager<NotificationPayload>;
  /** Each Module's rewording of its stored notices, applied to every loaded page. */
  notificationKinds: IInboxPageRewording<NotificationOwner>;
  /** Every Module's inbox kinds, to filter by the category they are filed under. */
  inboxKinds: InboxKinds;
  /** Reads the Church Timezone the `from`/`to` days are in. */
  churchRepository: ChurchRepository;
  /** The Ministry filter's options ("ministries with notices"). */
  ministryRepository: MinistryRepository;
}
