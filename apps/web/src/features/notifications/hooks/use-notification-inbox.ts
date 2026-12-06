import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { now } from '@church/time';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineState } from '../../volunteers/hooks/use-online-state';
import type { NotificationPageViewModel } from '../components/notifications-inbox-section.types';
import {
  notificationQueryKey,
  readCachedNotificationInbox,
  removeLegacyNotificationCache,
  unreadNotificationQueryKey,
  writeCachedNotificationInbox,
} from '../lib/notification-cache';
import { renderNotification } from '../lib/notification-render';
import type {
  ApplyReadInput,
  BuildViewPagesInput,
  ExtraPages,
  MapNotificationItemInput,
  MarkReadInput,
  MarkReadVariables,
  NotificationInboxItem,
} from '@/features/notifications/hooks/use-notification-inbox.types';
import type { CachedNotificationInbox } from '@/features/notifications/lib/notification-cache.types';
import type { GetNotifications200 } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatDayOf, formatInstantOf } from '@/shared/utils/church-time';
import { toastRequestError } from '@/shared/utils/toast-request-error';
import { notificationsApi } from '@/utils/api-instances';

const { pollIntervalMs } = appConfig.notifications;
const DETAIL_LABEL = {
  added: m.notification_detail_added,
  removed: m.notification_detail_removed,
  changed: m.notification_detail_changed,
};
const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 30 * 60 * 1000;

function mapNotificationItem({
  item,
  timeZone,
}: MapNotificationItemInput): NotificationInboxItem {
  const { title, summary, details, message } = renderNotification(item);
  // shortcut: the page shows the words as one text until #1480 rebuilds it.
  const body = [
    summary,
    ...details.map(({ change, text }) =>
      change ? `${DETAIL_LABEL[change]()}: ${text}` : text,
    ),
    ...(message ? [message] : []),
  ].join('\n');
  return {
    id: item.id,
    title,
    body,
    createdAt: item.createdAt,
    createdAtLabel: formatInstantOf({ value: item.createdAt, timeZone }),
    isUnread: item.readAt == null,
    source: item,
  };
}

/** Buckets notifications by the Church-Timezone day they were created on. */
function buildViewPages({
  items,
  timeZone,
}: BuildViewPagesInput): NotificationPageViewModel[] {
  const grouped = new Map<string, NotificationInboxItem[]>();
  for (const item of items) {
    const key = formatDayOf({ value: item.createdAt, timeZone });
    const bucket = grouped.get(key);
    if (bucket) bucket.push(item);
    else grouped.set(key, [item]);
  }
  return Array.from(grouped, ([dateBucketLabel, items]) => ({
    dateBucketLabel,
    items,
  }));
}

function markItemsRead({ items, ids, readAt }: MarkReadInput) {
  return items.map((item) =>
    item.readAt == null && (ids === 'all' || ids.has(item.id))
      ? { ...item, readAt }
      : item,
  );
}

/**
 * A Church Member's own inbox in the Active Church. Every cache — query key,
 * stored copy and loaded pages — is scoped to the
 * signed-in User and Active Church, so switching either shows none of the
 * other's rows. Only kind and data are cached; words are rendered on every
 * pass, so a locale change rewrites the whole history.
 */
export function useNotificationInbox() {
  const { churchTimezone } = useTimezone();
  const isOnline = useOnlineState();
  const queryClient = useQueryClient();
  const callerScope = useCallerCapabilitiesScope();
  const userId = callerScope?.userId;
  const churchId = callerScope?.churchId;
  const scope = useMemo(
    () => (userId && churchId ? { userId, churchId } : undefined),
    [userId, churchId],
  );
  const scopeKey = scope ? `${scope.userId}:${scope.churchId}` : '';
  const queryKey = scope
    ? notificationQueryKey(scope)
    : (['notifications'] as const);
  const cached = useMemo(
    () => (scope ? readCachedNotificationInbox(scope) : undefined),
    [scope],
  );

  const firstPageQuery = useQuery({
    queryKey,
    queryFn: () => notificationsApi.getNotifications(),
    enabled: scope !== undefined,
    gcTime: GC_TIME_MS,
    placeholderData: cached?.pages[0]
      ? {
          items: cached.pages[0],
          nextCursor: cached.pages[1] ? undefined : cached.nextCursor,
          unreadCount: cached.unreadCount,
        }
      : undefined,
    refetchInterval: isOnline ? pollIntervalMs : false,
    refetchOnMount: isOnline ? 'always' : false,
    refetchOnReconnect: true,
    staleTime: STALE_TIME_MS,
  });
  const firstPage = firstPageQuery.data;

  const [extra, setExtra] = useState<ExtraPages | undefined>();
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const activeExtra =
    extra?.scopeKey === scopeKey && extra.afterCursor === firstPage?.nextCursor
      ? extra
      : undefined;

  useEffect(() => {
    removeLegacyNotificationCache();
  }, []);

  // A scope change starts from nothing: no rows or paging carry over.
  const previousScopeKey = useRef(scopeKey);
  useEffect(() => {
    if (previousScopeKey.current === scopeKey) return;
    previousScopeKey.current = scopeKey;
    setExtra(undefined);
    setIsLoadingMore(false);
  }, [scopeKey]);

  const sourceItems = useMemo(
    () => [...(firstPage?.items ?? []), ...(activeExtra?.pages.flat() ?? [])],
    [firstPage?.items, activeExtra?.pages],
  );
  const nextCursor = activeExtra
    ? activeExtra.nextCursor
    : firstPage?.nextCursor;
  const unreadCount = firstPage?.unreadCount ?? 0;

  useEffect(() => {
    if (!scope || !firstPage || firstPageQuery.isPlaceholderData) return;
    const inbox: CachedNotificationInbox = {
      pages: [firstPage.items, ...(activeExtra?.pages ?? [])],
      nextCursor: activeExtra ? activeExtra.nextCursor : firstPage.nextCursor,
      unreadCount: firstPage.unreadCount,
    };
    writeCachedNotificationInbox({ scope, inbox });
  }, [scope, firstPage, firstPageQuery.isPlaceholderData, activeExtra]);

  const applyRead = ({ ids, unreadDelta }: ApplyReadInput) => {
    const readAt = now();
    queryClient.setQueryData<GetNotifications200>(queryKey, (current) =>
      current
        ? {
            ...current,
            items: markItemsRead({ items: current.items, ids, readAt }),
            unreadCount:
              ids === 'all'
                ? 0
                : Math.max(0, current.unreadCount - unreadDelta),
          }
        : current,
    );
    setExtra((current) =>
      current
        ? {
            ...current,
            pages: current.pages.map((page) =>
              markItemsRead({ items: page, ids, readAt }),
            ),
          }
        : current,
    );
  };

  // The bell's and Home's unread rows and the dashboard follow the server.
  const refreshAfterRead = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['volunteer-dashboard'] }),
      scope
        ? queryClient.invalidateQueries({
            queryKey: unreadNotificationQueryKey(scope),
          })
        : undefined,
    ]);

  const markRead = useMutation({
    mutationFn: ({ notificationId }: MarkReadVariables) =>
      notificationsApi.markNotificationRead(notificationId),
    onSuccess: async (
      _result,
      { notificationId, wasUnread, scopeKey: markedIn },
    ) => {
      // The inbox changed owner while this was in flight: nothing here to update.
      if (markedIn !== previousScopeKey.current) return;
      applyRead({
        ids: new Set([notificationId]),
        unreadDelta: wasUnread ? 1 : 0,
      });
      await refreshAfterRead();
    },
    onError: (error) => {
      toastRequestError({ error });
    },
  });

  const markAllRead = useMutation({
    mutationFn: (_markedIn: string) =>
      notificationsApi.markAllNotificationsRead(),
    onSuccess: async (_result, markedIn) => {
      if (markedIn !== previousScopeKey.current) return;
      applyRead({ ids: 'all', unreadDelta: 0 });
      await refreshAfterRead();
    },
    onError: (error) => {
      toastRequestError({ error });
    },
  });

  const loadMore = async () => {
    if (!nextCursor || isLoadingMore || !scope) return;
    const requestScopeKey = scopeKey;
    setIsLoadingMore(true);
    try {
      const page = await notificationsApi.getNotifications({
        cursor: nextCursor,
      });
      setExtra((current) => {
        // The inbox changed owner while this page was in flight.
        if (previousScopeKey.current !== requestScopeKey) return current;
        const loaded = activeExtra ? current : undefined;
        return {
          scopeKey: requestScopeKey,
          afterCursor: firstPage?.nextCursor,
          pages: [...(loaded?.pages ?? []), page.items],
          nextCursor: page.nextCursor,
        };
      });
    } finally {
      setIsLoadingMore(false);
    }
  };

  const locale = getLocale();
  const items = useMemo(
    () =>
      sourceItems.map((item) =>
        mapNotificationItem({ item, timeZone: churchTimezone }),
      ),
    [sourceItems, churchTimezone, locale],
  );
  const pages = useMemo(
    () => buildViewPages({ items, timeZone: churchTimezone }),
    [items, churchTimezone],
  );
  return {
    hasMore: nextCursor != null,
    isError: firstPageQuery.isError && items.length === 0,
    isLoading: firstPageQuery.isLoading,
    isLoadingMore,
    isMarkingAllRead: markAllRead.isPending,
    markingReadId: markRead.isPending
      ? markRead.variables?.notificationId
      : undefined,
    items,
    loadMore,
    markAllRead: () => markAllRead.mutate(scopeKey),
    markRead: (notificationId: string) =>
      markRead.mutate({
        notificationId,
        wasUnread:
          items.find((item) => item.id === notificationId)?.isUnread ?? false,
        scopeKey,
      }),
    pages,
    refresh: () => firstPageQuery.refetch(),
    unreadCount,
  };
}
