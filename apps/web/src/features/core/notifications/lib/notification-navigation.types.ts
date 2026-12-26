import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type { NotificationNavigationTarget } from '@/shared/components/notification-catalog.types';

export interface NotificationDestination {
  /** `null` for a Notification that opens nothing. */
  target: NotificationNavigationTarget | null;
  /** The notification had no destination this build can resolve. */
  isFallback: boolean;
}

export interface OpenNotificationInput extends NotificationOfInput {
  markRead: (notificationId: string) => void;
  navigate: (target: NotificationNavigationTarget) => void;
  /** Opened on the Notifications page, where one that opens nothing stays put. */
  onInbox?: boolean;
}
