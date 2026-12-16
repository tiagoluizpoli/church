import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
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
  if (query.isPending)
    return (
      <Pending label={m.home_notifications()}>
        <Skeleton className="h-6 w-48" />
      </Pending>
    );
  if (query.isError)
    return (
      <HomeError
        message={m.home_notifications_load_error()}
        onRetry={() => query.refetch()}
      />
    );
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
