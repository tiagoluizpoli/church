import type { ShownNotification } from '@/features/core/notifications/hooks/use-unread-notifications.types';

export interface BellListProps {
  rows: ShownNotification[];
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  onOpen: (row: ShownNotification) => void;
  /** Closes the bell when a link inside it is followed. */
  onLeave: () => void;
}

export interface UnreadBadgeProps {
  count: number;
}
