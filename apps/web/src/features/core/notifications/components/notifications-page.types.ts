import type { CalendarDay } from '@lunalabs/time';
import type { ReactNode } from 'react';
import type { NotificationInboxItem } from '@/features/core/notifications/hooks/use-notification-inbox.types';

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
  onToggle: () => void;
  /** Opens the target and marks the row read: the eye. */
  onOpen: () => void;
  /** Gets the row's actions, so focus can move to the eye once the menu goes away. */
  onMarkRead: (actions: HTMLElement) => void;
}

export interface NotificationTextProps extends NotificationItemProps {
  className?: string;
  /** Opens the target, as the row's eye does. */
  onOpen: () => void;
  children: ReactNode;
}

export interface NotificationTitleProps extends NotificationItemProps {
  title: string;
  /** Phone cards wrap the title to two lines at 16px; desktop rows keep one. */
  wrap?: boolean;
}

export interface NotificationLoadStateProps {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Set while filters are on: the empty state says so and offers to clear them. */
  onClearFilters?: () => void;
}

export interface MarkReadFromInput {
  item: NotificationInboxItem;
  /** The row's actions; once the row is read and its ⋯ menu goes, focus moves to the eye. */
  actions: HTMLElement;
}

/** A row whose open action takes focus once the server has marked it read. */
export interface PendingReadFocus {
  id: string;
  row: Element;
}
