import type { ShownNotification } from '@/features/notifications/hooks/use-unread-notifications.types';

export interface NotificationRowProps extends ShownNotification {
  onOpen: () => void;
}
