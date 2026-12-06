import type { NotificationItemViewModel } from '@/features/notifications/components/notifications-inbox-section.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface NotificationInboxItem extends NotificationItemViewModel {
  createdAt: string;
  /** The stored kind and frozen data; words and links are derived from it. */
  source: GetNotifications200ItemsItem;
}

export interface MapNotificationItemInput {
  item: GetNotifications200ItemsItem;
  timeZone: string;
}

export interface BuildViewPagesInput {
  items: NotificationInboxItem[];
  timeZone: string;
}

/** Pages loaded after the first, valid only for the scope and first page they followed. */
export interface ExtraPages {
  scopeKey: string;
  /** The first page's cursor when these were loaded; a poll that moves it drops them. */
  afterCursor: string | undefined;
  pages: GetNotifications200ItemsItem[][];
  nextCursor: string | undefined;
}

export interface MarkReadInput {
  items: GetNotifications200ItemsItem[];
  ids: ReadonlySet<string> | 'all';
  readAt: string;
}

export interface ApplyReadInput {
  ids: ReadonlySet<string> | 'all';
  /** Unread rows this action turned read; the server count is whole-inbox. */
  unreadDelta: number;
}

export interface MarkReadVariables {
  notificationId: string;
  wasUnread: boolean;
  scopeKey: string;
}
