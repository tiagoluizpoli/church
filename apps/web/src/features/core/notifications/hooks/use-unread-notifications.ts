import { appConfig } from '@church/app-config';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  ShownNotification,
  UseShownNotificationsInput,
} from '@/features/core/notifications/hooks/use-unread-notifications.types';
import {
  notificationQueryKey,
  unreadNotificationQueryKey,
} from '@/features/core/notifications/lib/notification-cache';
import type { NotificationScope } from '@/features/core/notifications/lib/notification-cache.types';
import { newestFirst } from '@/features/core/notifications/lib/notification-order';
import type {
  GetNotifications200,
  GetNotifications200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { useOnlineState } from '@/shared/hooks/use-online-state';
import { toastRequestError } from '@/shared/utils/toast-request-error';
import { notificationsApi } from '@/utils/api-instances';

const { pollIntervalMs } = appConfig.notifications;
/** The API's page cap: the bell and Home show the newest unread, never page. */
const UNREAD_LIMIT = 50;
const NO_ITEMS: GetNotifications200ItemsItem[] = [];

/**
 * The caller's unread Notifications in the Active Church, polled, for the bell
 * and Home. The server filters; `unreadCount` is the whole inbox's.
 */
export function useUnreadNotifications(scope: NotificationScope | undefined) {
  const isOnline = useOnlineState();
  const queryClient = useQueryClient();
  const queryKey = scope
    ? unreadNotificationQueryKey(scope)
    : (['notifications', 'unread'] as const);
  const query = useQuery({
    queryKey,
    queryFn: () =>
      notificationsApi.getNotifications({
        unread: 'true',
        limit: UNREAD_LIMIT,
      }),
    meta: { showsOwnError: true },
    enabled: scope !== undefined,
    refetchInterval: isOnline ? pollIntervalMs : false,
    refetchOnReconnect: true,
  });
  const markRead = useMutation({
    mutationFn: (notificationId: string) =>
      notificationsApi.markNotificationRead(notificationId),
    // Runs after the bell or Home is gone too: every inbox view follows the server.
    onSuccess: async (_result, notificationId) => {
      queryClient.setQueryData<GetNotifications200>(queryKey, (current) =>
        current?.items.some(({ id }) => id === notificationId)
          ? {
              ...current,
              items: current.items.filter(({ id }) => id !== notificationId),
              unreadCount: Math.max(0, current.unreadCount - 1),
            }
          : current,
      );
      await Promise.all([
        scope
          ? queryClient.invalidateQueries({
              queryKey: notificationQueryKey(scope),
            })
          : undefined,
        queryClient.invalidateQueries({ queryKey: ['volunteer-dashboard'] }),
      ]);
    },
    onError: (error) => toastRequestError({ error }),
  });
  return {
    items: query.data?.items ?? NO_ITEMS,
    unreadCount: query.data?.unreadCount ?? 0,
    isPending: query.isPending,
    isError: query.isError,
    refetch: () => query.refetch(),
    markRead: (notificationId: string) => markRead.mutate(notificationId),
  };
}

/**
 * The rows a surface shows while it is open: what was unread when it opened,
 * plus any that arrive later. A row read meanwhile stays, marked read, so the
 * list never shifts under the reader; polling adds, never removes.
 */
export function useShownNotifications({
  items,
  active,
}: UseShownNotificationsInput): ShownNotification[] {
  const [shown, setShown] = useState(NO_ITEMS);
  let next = shown;
  if (!active) {
    next = NO_ITEMS;
  } else {
    const shownIds = new Set(shown.map(({ id }) => id));
    const arrived = items.filter(({ id }) => !shownIds.has(id));
    // Past the 50-row cap an arrival can be older than shown rows: merge, don't prepend.
    if (arrived.length > 0)
      next = [...arrived, ...shown].sort((left, right) =>
        newestFirst({ left, right }),
      );
  }
  if (next !== shown) setShown(next);
  const unreadIds = new Set(items.map(({ id }) => id));
  return next.map((item) => ({ item, read: !unreadIds.has(item.id) }));
}
