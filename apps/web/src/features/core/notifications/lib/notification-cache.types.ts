import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** Identifies one inbox: a different User or Church is a different cache. */
export interface NotificationScope {
  userId: string;
  churchId: string;
}

export interface CachedNotificationInbox {
  pages: GetNotifications200ItemsItem[][];
  nextCursor?: string;
  unreadCount: number;
}

export interface WriteCachedNotificationInboxInput {
  scope: NotificationScope;
  inbox: CachedNotificationInbox;
}
