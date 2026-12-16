import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { now } from '@lunalabs/time';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  notificationQueryKey,
  readCachedNotificationInbox,
  removeLegacyNotificationCache,
  unreadNotificationQueryKey,
  writeCachedNotificationInbox,
} from '../lib/notification-cache';
import type {
  ApplyReadInput,
  ExtraPages,
  KeptRows,
  MapNotificationItemInput,
  MarkReadInput,
  MarkReadVariables,
  MergeKeptInput,
  NotificationInboxItem,
  UseNotificationInboxInput,
} from '@/features/core/notifications/hooks/use-notification-inbox.types';
import type { CachedNotificationInbox } from '@/features/core/notifications/lib/notification-cache.types';
import {
  isNotificationFiltered,
  notificationFilterParams,
} from '@/features/core/notifications/lib/notification-filters';
import { newestFirst } from '@/features/core/notifications/lib/notification-order';
import type {
  GetNotifications200,
  GetNotifications200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useOnlineState } from '@/shared/hooks/use-online-state';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { dayOf } from '@/shared/utils/church-time';
import { toastRequestError } from '@/shared/utils/toast-request-error';
import { notificationsApi } from '@/utils/api-instances';

const { pollIntervalMs } = appConfig.notifications;
const STALE_TIME_MS = 30 * 1000;
const GC_TIME_MS = 30 * 60 * 1000;

function toInboxItem({
  item,
  timeZone,
}: MapNotificationItemInput): NotificationInboxItem {
  return {
    id: item.id,
    day: dayOf({ value: item.createdAt, timeZone }),
    isUnread: item.readAt == null,
    source: item,
  };
}

function markItemsRead({ items, ids, readAt }: MarkReadInput) {
  return items.map((item) =>
    item.readAt == null && (ids === 'all' || ids.has(item.id))
      ? { ...item, readAt }
      : item,
  );
}

/** Rows read here under "Só não lidas" stay where they were, though the server no longer lists them. */
function mergeKept({ items, kept }: MergeKeptInput) {
  const listed = new Set(items.map(({ id }) => id));
  const missing = kept.filter(({ id }) => !listed.has(id));
  return missing.length === 0
    ? items
    : [...items, ...missing].sort((left, right) =>
        newestFirst({ left, right }),
      );
}

/**
 * A Church Member's own inbox in the Active Church. Every cache — query key,
 * stored copy and loaded pages — is scoped to the
 * signed-in User and Active Church, so switching either shows none of the
 * other's rows. Only kind and data are cached; the page renders the words,
 * so a locale change rewrites the whole history. Rows keep the server's
 * order: newest first.
 *
 * Filters go to the server as query params, never applied here; only the
 * unfiltered inbox is stored offline. Under "Só não lidas", a row read on
 * the page stays until the filters change or the page reloads.
 */
export function useNotificationInbox({ filters }: UseNotificationInboxInput) {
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
  const isFiltered = isNotificationFiltered(filters);
  const { unread, category, ministryId, from, to } = filters;
  // Memoised on the fields: a fresh filters object with the same values keeps the params.
  const params = useMemo(
    () => notificationFilterParams({ unread, category, ministryId, from, to }),
    [unread, category, ministryId, from, to],
  );
  const filterKey = JSON.stringify(params);
  const scopeKey = scope
    ? `${scope.userId}:${scope.churchId}:${filterKey}`
    : '';
  const inboxKey = scope
    ? notificationQueryKey(scope)
    : (['notifications'] as const);
  const queryKey = isFiltered ? [...inboxKey, 'filtered', params] : inboxKey;
  const cached = useMemo(
    () =>
      scope && !isFiltered ? readCachedNotificationInbox(scope) : undefined,
    [scope, isFiltered],
  );

  const firstPageQuery = useQuery({
    queryKey,
    queryFn: () =>
      isFiltered
        ? notificationsApi.getNotifications(params)
        : notificationsApi.getNotifications(),
    // The page shows its own error and retry.
    meta: { showsOwnError: true },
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
  const [kept, setKept] = useState<KeptRows | undefined>();
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const activeExtra =
    extra?.scopeKey === scopeKey && extra.afterCursor === firstPage?.nextCursor
      ? extra
      : undefined;

  useEffect(() => {
    removeLegacyNotificationCache();
  }, []);

  // A scope or filter change starts from nothing: no rows or paging carry over.
  const previousScopeKey = useRef(scopeKey);
  useEffect(() => {
    if (previousScopeKey.current === scopeKey) return;
    previousScopeKey.current = scopeKey;
    setExtra(undefined);
    setIsLoadingMore(false);
    setKept(undefined);
  }, [scopeKey]);
  const keptItems = kept?.scopeKey === scopeKey ? kept.items : undefined;
  const keep = (rows: GetNotifications200ItemsItem[]) => {
    if (!filters.unread || rows.length === 0) return;
    const readAt = now();
    setKept((current) => ({
      scopeKey,
      items: [
        ...(current?.scopeKey === scopeKey ? current.items : []),
        ...rows.map((row) => ({ ...row, readAt: row.readAt ?? readAt })),
      ],
    }));
  };

  const listedItems = useMemo(
    () => [...(firstPage?.items ?? []), ...(activeExtra?.pages.flat() ?? [])],
    [firstPage?.items, activeExtra?.pages],
  );
  const sourceItems = useMemo(
    () =>
      keptItems
        ? mergeKept({ items: listedItems, kept: keptItems })
        : listedItems,
    [listedItems, keptItems],
  );
  const nextCursor = activeExtra
    ? activeExtra.nextCursor
    : firstPage?.nextCursor;
  const unreadCount = firstPage?.unreadCount ?? 0;

  useEffect(() => {
    if (!scope || isFiltered || !firstPage || firstPageQuery.isPlaceholderData)
      return;
    const inbox: CachedNotificationInbox = {
      pages: [firstPage.items, ...(activeExtra?.pages ?? [])],
      nextCursor: activeExtra ? activeExtra.nextCursor : firstPage.nextCursor,
      unreadCount: firstPage.unreadCount,
    };
    writeCachedNotificationInbox({ scope, inbox });
  }, [
    scope,
    isFiltered,
    firstPage,
    firstPageQuery.isPlaceholderData,
    activeExtra,
  ]);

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

  // The bell's and Home's unread rows and the dashboard follow the server;
  // the inbox's other filtered views refetch when next shown.
  const refreshAfterRead = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['volunteer-dashboard'] }),
      scope
        ? queryClient.invalidateQueries({
            queryKey: notificationQueryKey(scope),
            refetchType: 'none',
          })
        : undefined,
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
      keep(sourceItems.filter(({ id }) => id === notificationId));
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
      keep(sourceItems.filter(({ readAt }) => readAt == null));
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
        ...params,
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
    } catch {
      // A direct read, outside the QueryCache: say so here, or the button just stops.
      toast.error(m.notification_load_more_error());
    } finally {
      setIsLoadingMore(false);
    }
  };

  const items = useMemo(
    () =>
      sourceItems.map((item) =>
        toInboxItem({ item, timeZone: churchTimezone }),
      ),
    [sourceItems, churchTimezone],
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
    refresh: () => firstPageQuery.refetch(),
    unreadCount,
  };
}
