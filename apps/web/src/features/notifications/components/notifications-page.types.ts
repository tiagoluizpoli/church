import type { CalendarDay } from '@church/time';
import type { ReactNode } from 'react';
import type { NotificationInboxItem } from '@/features/notifications/hooks/use-notification-inbox.types';
import type { NotificationFilters } from '@/features/notifications/lib/notification-filters.types';

/** One line of the page's table: a day heading, a Notification, or its expanded detail. */
export type NotificationTableRow =
  | { type: 'day'; id: string; day: CalendarDay }
  | { type: 'item'; id: string; item: NotificationInboxItem }
  | { type: 'detail'; id: string; item: NotificationInboxItem };

export interface NotificationTableRowsInput {
  /** In the server's order, newest first: a day starts where the day changes. */
  items: NotificationInboxItem[];
  expanded: ReadonlySet<string>;
}

export interface NotificationItemProps {
  item: NotificationInboxItem;
}

export interface NotificationRowButtonsProps extends NotificationItemProps {
  expanded: boolean;
  isMarkingRead: boolean;
  onToggle: () => void;
  /** Gets the clicked button, so focus can move once it goes away. */
  onMarkRead: (button: HTMLElement) => void;
}

export interface NotificationOpenAreaProps extends NotificationItemProps {
  onOpen: () => void;
  className?: string;
  children: ReactNode;
}

export interface NotificationTitleProps extends NotificationItemProps {
  title: string;
  /** Phone cards wrap the title to two lines at 16px; desktop rows keep one. */
  wrap?: boolean;
}

export interface ActionTagProps {
  /** The verb for a kind that needs the person; nothing for the rest. */
  action?: string;
}

export interface NotificationLoadStateProps {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Set while filters are on: the empty state says so and offers to clear them. */
  onClearFilters?: () => void;
}

export interface NotificationsPageProps {
  filters: NotificationFilters;
  onFiltersChange: (filters: NotificationFilters) => void;
}

export interface MarkReadFromInput {
  item: NotificationInboxItem;
  /** The "Marcar como lida" button pressed; focus leaves it once the row is read. */
  button: HTMLElement;
}

/** A row whose open action takes focus once the server has marked it read. */
export interface PendingReadFocus {
  id: string;
  row: Element;
}
