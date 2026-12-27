import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type { NotificationNavigationTarget } from '@/shared/components/notification-catalog.types';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';

export interface NotificationDestination {
  /** `null` for a Notification that opens nothing. */
  target: NotificationNavigationTarget | null;
  /** The notification had no destination this build can resolve. */
  isFallback: boolean;
}

export interface NotificationDestinationInput extends NotificationOfInput {
  /** The reader's own: some places open only for who may see them. */
  access: CallerAccess;
}

export interface OpenNotificationInput extends NotificationDestinationInput {
  markRead: (notificationId: string) => void;
  navigate: (target: NotificationNavigationTarget) => void;
  /** Opened on the Notifications page, where one that opens nothing stays put. */
  onInbox?: boolean;
}
