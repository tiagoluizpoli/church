export interface NotificationItemViewModel {
  id: string;
  title: string;
  body: string;
  createdAtLabel: string;
  isUnread: boolean;
}

export interface NotificationPageViewModel {
  dateBucketLabel: string;
  items: NotificationItemViewModel[];
}

export interface NotificationsInboxLoadState {
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

export interface NotificationsInboxItemActions
  extends NotificationsInboxLoadState {
  onOpenNotification: (notificationId: string) => void;
  onMarkRead: (notificationId: string) => void;
  /** The notification whose mark-read call is in flight. */
  markingReadId?: string;
}

export interface NotificationsInboxFullModeProps
  extends NotificationsInboxItemActions {
  variant: 'full';
  unreadCount: number;
  pages: NotificationPageViewModel[];
  isLoadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onMarkAllRead: () => void;
  isMarkingAllRead?: boolean;
}

export interface NotificationsInboxCompactModeProps
  extends NotificationsInboxItemActions {
  variant: 'compact';
  items: NotificationItemViewModel[];
  onViewAll?: () => void;
}

export type NotificationsInboxSectionProps =
  | NotificationsInboxFullModeProps
  | NotificationsInboxCompactModeProps;
