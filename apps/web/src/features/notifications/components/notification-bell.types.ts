import type { NotificationInboxItem } from '@/features/notifications/hooks/use-notification-inbox.types';

export interface NotificationBellViewModel {
  unreadCount: number;
  recentItems: NotificationInboxItem[];
  hasMore: boolean;
}

export interface SelectNotificationBellViewModelInput {
  items: NotificationInboxItem[];
  unreadCount: number;
  hasMore: boolean;
}
