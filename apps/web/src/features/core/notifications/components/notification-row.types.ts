import type { ShownNotification } from '@/features/core/notifications/hooks/use-unread-notifications.types';

export interface NotificationRowProps extends ShownNotification {
  onOpen: () => void;
}
