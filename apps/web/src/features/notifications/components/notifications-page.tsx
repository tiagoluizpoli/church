import './notifications-page.css';
import { m } from '@church/i18n/messages';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, CheckCheck, ChevronDown, MailOpen } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { NotificationFilterBar } from '@/features/notifications/components/notification-filter-bar';
import type {
  ActionTagProps,
  MarkReadFromInput,
  NotificationItemProps,
  NotificationLoadStateProps,
  NotificationOpenAreaProps,
  NotificationRowButtonsProps,
  NotificationTableRow,
  NotificationTableRowsInput,
  NotificationTitleProps,
  PendingReadFocus,
} from '@/features/notifications/components/notifications-page.types';
import { useNotificationInbox } from '@/features/notifications/hooks/use-notification-inbox';
import type { NotificationInboxItem } from '@/features/notifications/hooks/use-notification-inbox.types';
import { isNotificationFiltered } from '@/features/notifications/lib/notification-filters';
import type { NotificationFilters } from '@/features/notifications/lib/notification-filters.types';
import {
  openNotification,
  resolveNotificationLinks,
} from '@/features/notifications/lib/notification-navigation';
import { renderNotification } from '@/features/notifications/lib/notification-render';
import type { NotificationDetailLabel } from '@/features/notifications/lib/notification-render.types';
import { notificationUnreadLabel } from '@/features/notifications/lib/notification-unread-label';
import { notificationDayHeading } from '@/features/notifications/lib/notification-when';
import { cn } from '@/lib/utils';
import { KindChip } from '@/shared/components/kind-chip';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatTimeOf } from '@/shared/utils/church-time';

const route = getRouteApi('/app/_active-church/notifications');

const DETAIL_LABEL: Record<NotificationDetailLabel, () => string> = {
  added: m.notification_detail_added,
  removed: m.notification_detail_removed,
  changed: m.notification_detail_changed,
};

/** 36px on desktop, 44px where the pointer is a finger. */
const ROW_BUTTON = 'size-11 md:size-9 pointer-coarse:size-11';

/** Day rows above each day's Notifications, the expanded detail under its row. */
function tableRows({
  items,
  expanded,
}: NotificationTableRowsInput): NotificationTableRow[] {
  return items.flatMap((item, index): NotificationTableRow[] => [
    ...(item.day !== items[index - 1]?.day
      ? [{ type: 'day' as const, id: `day-${item.day}`, day: item.day }]
      : []),
    { type: 'item', id: item.id, item },
    ...(expanded.has(item.id)
      ? [{ type: 'detail' as const, id: `${item.id}-detail`, item }]
      : []),
  ]);
}

function hasDetail(item: NotificationInboxItem): boolean {
  const { details, message } = renderNotification(item.source);
  return details.length > 0 || message != null;
}

/** The verb for a kind that needs the person: a tag inside the row's click, not a button. */
function ActionTag({ action }: ActionTagProps) {
  if (!action) return null;
  return (
    <span className="radius-control inline-flex h-6 shrink-0 items-center gap-1 bg-primary/10 px-2 font-semibold text-primary text-xs">
      {action}
      <ArrowRight aria-hidden className="size-3" />
    </span>
  );
}

/** The full text, one line per Shift or change, never cut short, then any message. */
function NotificationDetail({ item }: NotificationItemProps) {
  const { details, message } = renderNotification(item.source);
  const links = resolveNotificationLinks(item.source);
  const labelled = details.some(({ change }) => change);
  return (
    <div className="grid gap-1.5 text-sm">
      {links.length > 0
        ? links.map(({ label, target }) => (
            <Link
              key={label}
              {...target}
              className="w-fit font-medium text-primary underline-offset-2 hover:underline"
            >
              {label}
            </Link>
          ))
        : details.map(({ change, text }) => (
            <div
              key={`${change}:${text}`}
              className="flex flex-wrap gap-x-3 gap-y-0.5"
            >
              {labelled ? (
                <span
                  className="notification-detail-label w-24 shrink-0 font-semibold text-xs leading-5"
                  data-change={change}
                >
                  {change ? DETAIL_LABEL[change]() : null}
                </span>
              ) : null}
              <span className="tabular-nums">{text}</span>
            </div>
          ))}
      {message ? (
        <p className="text-pretty text-muted-foreground">{message}</p>
      ) : null}
    </div>
  );
}

/** Title, summary and verb tag: one click that marks it read and opens its target. */
function OpenArea({
  item,
  onOpen,
  className,
  children,
}: NotificationOpenAreaProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-notification-open
      className={cn(
        'group/open radius-control min-h-11 min-w-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {item.isUnread ? (
        <>
          <span className="sr-only">{`${m.notification_unread_badge()}:`}</span>{' '}
        </>
      ) : null}
      {children}
    </button>
  );
}

/** Ends the title as a sentence for a screen reader, which reads the row as one name. */
function Pause() {
  return (
    <>
      <span className="sr-only">.</span>{' '}
    </>
  );
}

function Title({ item, title, wrap }: NotificationTitleProps) {
  return (
    <span
      className={cn(
        'text-foreground group-hover/open:underline',
        wrap ? 'line-clamp-2 text-base' : 'truncate text-sm',
        item.isUnread ? 'font-semibold' : 'font-medium',
      )}
    >
      {title}
    </span>
  );
}

/** The chevron (only when there is more to read), then "Marcar como lida" while unread. */
function RowButtons({
  item,
  expanded,
  isMarkingRead,
  onToggle,
  onMarkRead,
}: NotificationRowButtonsProps) {
  return (
    <span className="flex items-center justify-end gap-1">
      {hasDetail(item) ? (
        <Button
          type="button"
          variant="ghost"
          className={ROW_BUTTON}
          aria-expanded={expanded}
          aria-label={
            expanded
              ? m.notification_details_collapse()
              : m.notification_details_expand()
          }
          onClick={onToggle}
        >
          <ChevronDown
            className={cn(
              'size-5 transition-transform',
              expanded && 'rotate-180',
            )}
          />
        </Button>
      ) : (
        <span className={ROW_BUTTON} />
      )}
      {item.isUnread ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className={ROW_BUTTON}
                disabled={isMarkingRead}
                aria-label={m.notification_mark_read()}
                onClick={(event) => onMarkRead(event.currentTarget)}
              >
                {isMarkingRead ? <Spinner /> : <MailOpen className="size-5" />}
              </Button>
            }
          />
          <TooltipContent>{m.notification_mark_read()}</TooltipContent>
        </Tooltip>
      ) : (
        <span className={ROW_BUTTON} />
      )}
    </span>
  );
}

function LoadState({
  isLoading,
  isError,
  onRetry,
  onClearFilters,
}: NotificationLoadStateProps) {
  if (isLoading) {
    return (
      <Pending className="grid gap-3 md:gap-0" label={m.notification_loading()}>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-27 w-full md:mt-px md:h-12" />
        ))}
      </Pending>
    );
  }
  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{m.notification_load_error()}</AlertTitle>
        <AlertDescription>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-0"
            onClick={onRetry}
          >
            {m.notification_retry()}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (onClearFilters) {
    return (
      <div className="grid justify-items-center gap-3 py-6" role="status">
        <p className="text-muted-foreground">
          {m.notification_empty_filtered()}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 md:min-h-9"
          onClick={onClearFilters}
        >
          {m.notification_filters_clear_all()}
        </Button>
      </div>
    );
  }
  return (
    <Alert>
      <AlertTitle>{m.notification_empty_title()}</AlertTitle>
      <AlertDescription>{m.notification_empty_description()}</AlertDescription>
    </Alert>
  );
}

const COLUMNS: () => DataTableColumn[] = () => [
  { id: 'kind', name: m.notification_column_kind(), hideName: true },
  {
    id: 'notification',
    name: m.notification_column_notification(),
    isRowHeader: true,
  },
  { id: 'when', name: m.notification_column_when(), hideName: true },
  { id: 'actions', name: m.notification_column_actions() },
];

/**
 * The signed-in Church Member's Notifications, a table grouped by day in the
 * server's order. A row opens its target; the chevron reads it in place.
 * Opening or expanding a row marks it read. The filters are the address's,
 * sent to the server.
 */
export function NotificationsPage() {
  // Only the known filters: the router keeps unknown keys in the search.
  // Only the set filters: the router keeps the address's other keys.
  const filters = route.useSearch({
    select: ({
      unread,
      category,
      ministryId,
      from,
      to,
    }): NotificationFilters => ({
      ...(unread && { unread }),
      ...(category && { category }),
      ...(ministryId && { ministryId }),
      ...(from && { from }),
      ...(to && { to }),
    }),
  });
  const navigateSearch = route.useNavigate();
  const onFiltersChange = useCallback(
    (next: NotificationFilters) =>
      navigateSearch({ search: next, replace: true }),
    [navigateSearch],
  );
  const navigate = useNavigate();
  const { churchTimezone: timeZone } = useTimezone();
  const inbox = useNotificationInbox({ filters });
  // Under "Só não lidas", a row read here stays until the filters change: dimmed.
  const dimRead = filters.unread === true;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const rows = tableRows({ items: inbox.items, expanded });

  const open = (item: NotificationInboxItem) =>
    openNotification({
      item: item.source,
      markRead: inbox.markRead,
      navigate: (target) => navigate(target),
    });
  const toggle = (item: NotificationInboxItem) => {
    if (!expanded.has(item.id) && item.isUnread) inbox.markRead(item.id);
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(item.id)) next.add(item.id);
      return next;
    });
  };
  // "Marcar como lida" leaves once the row is read: focus moves to the row's open action.
  const readFocus = useRef<PendingReadFocus | undefined>(undefined);
  useEffect(() => {
    const pending = readFocus.current;
    if (!pending) return;
    if (inbox.items.find(({ id }) => id === pending.id)?.isUnread !== false)
      return;
    readFocus.current = undefined;
    // After the grid's own focus repair, which would land on a neighbouring row.
    const timer = setTimeout(() =>
      pending.row
        .querySelector<HTMLElement>('[data-notification-open]')
        ?.focus(),
    );
    return () => clearTimeout(timer);
  }, [inbox.items]);
  const markRead = ({ item, button }: MarkReadFromInput) => {
    const row = button.closest('[role="row"], [role="listitem"]');
    if (row && button === document.activeElement) {
      readFocus.current = { id: item.id, row };
    }
    inbox.markRead(item.id);
  };
  const buttons = (item: NotificationInboxItem) => (
    <RowButtons
      item={item}
      expanded={expanded.has(item.id)}
      isMarkingRead={inbox.markingReadId === item.id}
      onToggle={() => toggle(item)}
      onMarkRead={(button) => markRead({ item, button })}
    />
  );

  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title={m.notification_inbox_title()}
        description={m.notification_inbox_description()}
        autoFocusTitle
      />
      <NotificationFilterBar filters={filters} onChange={onFiltersChange} />
      <Card className="surface-panel">
        <CardContent className="grid gap-2">
          {inbox.items.length === 0 ? (
            <LoadState
              isLoading={inbox.isLoading}
              isError={inbox.isError}
              onRetry={inbox.refresh}
              onClearFilters={
                isNotificationFiltered(filters)
                  ? () => onFiltersChange({})
                  : undefined
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-muted-foreground text-sm" aria-live="polite">
                  {inbox.unreadCount > 0
                    ? notificationUnreadLabel(inbox.unreadCount)
                    : m.notification_bell_all_read()}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={inbox.unreadCount === 0 || inbox.isMarkingAllRead}
                  onClick={inbox.markAllRead}
                  className="-mr-2 min-h-11 md:min-h-9"
                >
                  {inbox.isMarkingAllRead ? <Spinner /> : <CheckCheck />}
                  {m.notification_mark_all_read()}
                </Button>
              </div>
              <DataTable<NotificationTableRow>
                aria-label={m.notification_inbox_title()}
                columns={COLUMNS()}
                items={rows}
                mobileItems={rows.filter((row) => row.type !== 'detail')}
                mobileListTestId="notifications-mobile-list"
                rowId={({ item: row }) => row.id}
                // Rows are fresh objects each render, and these are what cells read besides them.
                dependencies={[
                  expanded,
                  inbox.markingReadId,
                  inbox.items,
                  dimRead,
                ]}
                rowSpansColumns={({ item: row }) => row.type !== 'item'}
                rowClassName={({ item: row }) =>
                  row.type === 'day'
                    ? 'notification-day-row'
                    : row.type === 'detail'
                      ? 'notification-detail-row'
                      : dimRead && !row.item.isUnread
                        ? 'opacity-60'
                        : undefined
                }
                renderCell={({ item: row, column }) => {
                  if (row.type === 'day') {
                    return (
                      <span className="font-semibold text-sm">
                        {notificationDayHeading({ day: row.day, timeZone })}
                      </span>
                    );
                  }
                  const { item } = row;
                  // Lines up with the title: past the chip column and its padding.
                  if (row.type === 'detail') {
                    return (
                      <div className="py-1.5 pl-16">
                        <NotificationDetail item={item} />
                      </div>
                    );
                  }
                  const words = renderNotification(item.source);
                  if (column.id === 'kind') {
                    return (
                      <KindChip
                        category={
                          words.unknownKind ? undefined : item.source.category
                        }
                        unread={item.isUnread}
                      />
                    );
                  }
                  if (column.id === 'when') {
                    return (
                      <span className="whitespace-nowrap text-muted-foreground text-sm tabular-nums">
                        {formatTimeOf({
                          value: item.source.createdAt,
                          timeZone,
                        })}
                      </span>
                    );
                  }
                  if (column.id === 'actions') return buttons(item);
                  return (
                    <OpenArea
                      item={item}
                      onOpen={() => open(item)}
                      className="flex w-full max-w-4xl items-center gap-3"
                    >
                      <Title item={item} title={words.title} />
                      <Pause />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                        {words.summary}
                      </span>{' '}
                      <ActionTag action={words.action} />
                    </OpenArea>
                  );
                }}
                renderMobileCard={({ item: row }) => {
                  if (row.type === 'day') {
                    return (
                      <p className="pt-3 pb-1 font-semibold text-sm">
                        {notificationDayHeading({ day: row.day, timeZone })}
                      </p>
                    );
                  }
                  const { item } = row;
                  const words = renderNotification(item.source);
                  const isExpanded = expanded.has(item.id);
                  return (
                    <div
                      className={cn(
                        'surface-subtle grid gap-3 p-3',
                        dimRead && !item.isUnread && 'opacity-60',
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <KindChip
                          category={
                            words.unknownKind ? undefined : item.source.category
                          }
                          unread={item.isUnread}
                          className="size-9!"
                        />
                        <OpenArea
                          item={item}
                          onOpen={() => open(item)}
                          className="grid flex-1 gap-1"
                        >
                          <Title item={item} title={words.title} wrap />
                          <Pause />
                          <span className="line-clamp-2 text-pretty text-muted-foreground text-sm">
                            {words.summary}
                          </span>{' '}
                          <span className="flex items-center gap-2 text-muted-foreground text-sm tabular-nums">
                            {formatTimeOf({
                              value: item.source.createdAt,
                              timeZone,
                            })}{' '}
                            <ActionTag action={words.action} />
                          </span>
                        </OpenArea>
                      </div>
                      {isExpanded ? (
                        <div className="border-t pt-3">
                          <NotificationDetail item={item} />
                        </div>
                      ) : null}
                      {hasDetail(item) || item.isUnread ? (
                        <fieldset
                          aria-label={m.notification_column_actions()}
                          className="-mx-1 -mb-1 flex justify-end border-t pt-1"
                        >
                          {buttons(item)}
                        </fieldset>
                      ) : null}
                    </div>
                  );
                }}
              />
              {inbox.hasMore ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={inbox.isLoadingMore}
                  className="min-h-11 w-full md:min-h-0 md:w-fit"
                  onClick={inbox.loadMore}
                >
                  {inbox.isLoadingMore ? <Spinner /> : null}
                  {inbox.isLoadingMore
                    ? m.notification_loading_more()
                    : m.notification_load_more()}
                </Button>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}
