import { useQuery } from '@tanstack/react-query';
import { notificationQueryKey } from '@/features/core/notifications/lib/notification-cache';
import type { GetNotificationMinistryOptions200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { notificationsApi } from '@/utils/api-instances';

const NO_OPTIONS: GetNotificationMinistryOptions200ItemsItem[] = [];

/** The Ministério filter's options: the Ministries the caller's own Notifications name, by name. */
export function useNotificationMinistryOptions() {
  const scope = useCallerCapabilitiesScope();
  const userId = scope?.userId;
  const churchId = scope?.churchId;
  const query = useQuery({
    queryKey:
      userId && churchId
        ? [...notificationQueryKey({ userId, churchId }), 'ministries']
        : ['notifications', 'ministries'],
    queryFn: () => notificationsApi.getNotificationMinistryOptions(),
    enabled: userId !== undefined && churchId !== undefined,
    // A failed read leaves the filter at "Todos"; the list itself still works.
    meta: { showsOwnError: true },
  });
  return query.data?.items ?? NO_OPTIONS;
}
