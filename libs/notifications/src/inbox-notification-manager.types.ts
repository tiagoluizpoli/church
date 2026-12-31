import type {
  NotificationOwner,
  NotificationPage,
  NotificationPayloadShape,
} from './notification';
import type {
  NotificationListFilters,
  NotificationRepository,
} from './notification.repository';
import type { NotificationId } from './notification-id';

export interface ListInboxInput
  extends NotificationOwner,
    NotificationListFilters {
  cursor?: string;
  limit?: number;
}

export interface InboxPage<TPayload extends NotificationPayloadShape>
  extends NotificationPage<TPayload> {
  /** Unread rows in the whole inbox, not only the loaded pages. */
  unreadCount: number;
}

export interface MarkInboxNotificationReadInput extends NotificationOwner {
  notificationId: NotificationId;
}

/** A recipient's own inbox. The owner always comes from the caller's session, never the request. */
export interface IInboxNotificationManager<
  TPayload extends NotificationPayloadShape,
> {
  /** Filters narrow the items only; `unreadCount` stays the whole inbox. */
  list(input: ListInboxInput): Promise<InboxPage<TPayload>>;
  /** Throws NotFoundError for a missing, foreign-recipient or foreign-scope Notification alike. */
  markRead(input: MarkInboxNotificationReadInput): Promise<void>;
  markAllRead(input: NotificationOwner): Promise<void>;
}

export interface InboxNotificationManagerDependencies<
  TPayload extends NotificationPayloadShape,
  TTx,
> {
  notificationRepository: NotificationRepository<TPayload, TTx>;
  /** Page size when the caller names none. */
  defaultPageSize: number;
}
