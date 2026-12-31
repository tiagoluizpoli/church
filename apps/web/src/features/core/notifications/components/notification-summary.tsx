import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { notificationQueryKey } from '@/features/core/notifications/lib/notification-cache';
import { notificationUnreadLabel } from '@/features/core/notifications/lib/notification-unread-label';
import { HomeError } from '@/shared/components/home-error';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import { notificationsApi } from '@/utils/api-instances';

export function NotificationSummary({ churchId, userId }: HomeSectionProps) {
  const query = useQuery({
    queryKey: notificationQueryKey({ churchId, userId }),
    queryFn: () => notificationsApi.getNotifications(),
    meta: { showsOwnError: true },
  });
  if (query.isPending) return null;
  if (query.isError)
    return (
      <HomeError
        message={m.home_notifications_load_error()}
        onRetry={() => query.refetch()}
      />
    );
  // With nothing unread the bell, right above, already says so.
  if (query.data.unreadCount === 0) return null;
  return (
    <Link
      to="/app/notifications"
      className="inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4"
    >
      {m.home_notifications()} ·{' '}
      {notificationUnreadLabel(query.data.unreadCount)}
    </Link>
  );
}
