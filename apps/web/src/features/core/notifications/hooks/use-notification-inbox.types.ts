import type { CalendarDay } from '@lunalabs/time';
import type { NotificationFilters } from '@/features/core/notifications/lib/notification-filters.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface UseNotificationInboxInput {
  /** Sent to the server as the list's query params. */
  filters: NotificationFilters;
}

export interface NotificationInboxItem {
  id: string;
  /** The Church-Timezone day it arrived on; the page groups rows by it. */
  day: CalendarDay;
  isUnread: boolean;
  /** The stored kind and frozen data; words and links are derived from it. */
  source: GetNotifications200ItemsItem;
}

export interface MapNotificationItemInput {
  item: GetNotifications200ItemsItem;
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

/** Rows read on the page under "Só não lidas", for the scope and filters they were read under. */
export interface KeptRows {
  scopeKey: string;
  items: GetNotifications200ItemsItem[];
}

export interface MergeKeptInput {
  items: GetNotifications200ItemsItem[];
  kept: GetNotifications200ItemsItem[];
}

export interface CompareRowsInput {
  left: GetNotifications200ItemsItem;
  right: GetNotifications200ItemsItem;
}
