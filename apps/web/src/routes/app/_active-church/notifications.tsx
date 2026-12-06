import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { NotificationsInboxSection } from '@/features/notifications/components/notifications-inbox-section';
import { useNotificationInbox } from '@/features/notifications/hooks/use-notification-inbox';
import { openNotification } from '@/features/notifications/lib/notification-navigation';

export const Route = createFileRoute('/app/_active-church/notifications')({
  component: RouteComponent,
});

function RouteComponent() {
  const navigate = useNavigate();
  const inbox = useNotificationInbox();

  const handleOpenNotification = (notificationId: string) => {
    const notification = inbox.items.find(({ id }) => id === notificationId);
    if (!notification) return;
    openNotification({
      item: notification.source,
      markRead: inbox.markRead,
      navigate: (target) => navigate(target),
    });
  };

  return (
    <NotificationsInboxSection
      variant="full"
      unreadCount={inbox.unreadCount}
      pages={inbox.pages}
      isLoading={inbox.isLoading}
      isError={inbox.isError}
      onRetry={inbox.refresh}
      isLoadingMore={inbox.isLoadingMore}
      hasMore={inbox.hasMore}
      onLoadMore={inbox.loadMore}
      onOpenNotification={handleOpenNotification}
      onMarkRead={inbox.markRead}
      onMarkAllRead={inbox.markAllRead}
      isMarkingAllRead={inbox.isMarkingAllRead}
      markingReadId={inbox.markingReadId}
    />
  );
}
