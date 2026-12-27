import './notifications-page.css';
import { m } from '@church/i18n/messages';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { CheckCheck, ChevronDown, MailOpen } from 'lucide-react';
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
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
import { NotificationActionTag } from '@/features/core/notifications/components/notification-action-tag';
import { NotificationFilterBar } from '@/features/core/notifications/components/notification-filter-bar';
import { NotificationNamePause } from '@/features/core/notifications/components/notification-name-pause';
import type {
  MarkReadFromInput,
  NotificationItemProps,
  NotificationLoadStateProps,
  NotificationRowButtonsProps,
  NotificationTableRow,
  NotificationTableRowsInput,
  NotificationTextProps,
  NotificationTitleProps,
  PendingReadFocus,
} from '@/features/core/notifications/components/notifications-page.types';
import { useNotificationInbox } from '@/features/core/notifications/hooks/use-notification-inbox';
import type { NotificationInboxItem } from '@/features/core/notifications/hooks/use-notification-inbox.types';
import { isNotificationFiltered } from '@/features/core/notifications/lib/notification-filters';
import type { NotificationFilters } from '@/features/core/notifications/lib/notification-filters.types';
import {
  openNotification,
  resolveNotificationDestination,
  resolveNotificationLinks,
} from '@/features/core/notifications/lib/notification-navigation';
import { renderNotification } from '@/features/core/notifications/lib/notification-render';
import { notificationUnreadLabel } from '@/features/core/notifications/lib/notification-unread-label';
import { notificationDayHeading } from '@/features/core/notifications/lib/notification-when';
import { LG_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { KindChip } from '@/shared/components/kind-chip';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';
import type {
  NotificationDetailLabel,
  NotificationWords,
} from '@/shared/components/notification-catalog.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatTimeOf } from '@/shared/utils/church-time';

const route = getRouteApi('/app/_active-church/notifications');

const DETAIL_LABEL: Record<NotificationDetailLabel, () => string> = {
  added: m.notification_detail_added,
  removed: m.notification_detail_removed,
  changed: m.notification_detail_changed,
};

interface NotificationLineProps extends NotificationTextProps {
  words: NotificationWords;
}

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

function hasDetail({ details, message }: NotificationWords): boolean {
  return details.length > 0 || message != null;
}

/** The full text, one line per Shift or change, never cut short, then any message. */
function NotificationDetail({ item }: NotificationItemProps) {
  const catalog = useNotificationCatalog();
  const { details, message } = renderNotification({
    item: item.source,
    catalog,
  });
  const links = resolveNotificationLinks({ item: item.source, catalog });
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

/** Title, summary and verb tag, read as one line. Tapping it opens the target; it stays out of
 * the tab order, where the row's eye is the same action. */
function NotificationText({
  item,
  className,
  onOpen,
  children,
  ...props
}: NotificationTextProps & ComponentProps<'button'>) {
  return (
    <button
      {...props}
      type="button"
      tabIndex={-1}
      onClick={onOpen}
      className={cn('min-w-0 cursor-pointer text-left', className)}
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

function isCut(row: Element | null): boolean {
  const texts = [...(row?.querySelectorAll('.truncate') ?? [])];
  return texts.some((text) => text.scrollWidth > text.clientWidth);
}

/** The desktop row's line. When it cuts the title or summary, hover or keyboard focus shows both whole. */
function NotificationLine({ words, ...props }: NotificationLineProps) {
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLButtonElement>(null);
  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => setOpen(next && isCut(line.current))}
    >
      <TooltipTrigger render={<NotificationText {...props} ref={line} />} />
      <TooltipContent className="grid gap-1 text-pretty">
        <span className="font-semibold">{words.title}</span>
        <span>{words.summary}</span>
      </TooltipContent>
    </Tooltip>
  );
}

function Title({ item, title, wrap }: NotificationTitleProps) {
  return (
    <span
      className={cn(
        'text-foreground',
        wrap ? 'text-base' : 'truncate text-sm',
        item.isUnread ? 'font-semibold' : 'font-medium',
      )}
    >
      {title}
    </span>
  );
}

/** The chevron (only when there is more to read), then the row actions: the eye that opens the
 * target, and the ⋯ menu with "Marcar como lida" while unread. */
function RowButtons({
  item,
  expanded,
  onToggle,
  onOpen,
  onMarkRead,
}: NotificationRowButtonsProps) {
  const actions = useRef<HTMLSpanElement>(null);
  const catalog = useNotificationCatalog();
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const words = renderNotification({ item: item.source, catalog });
  const { title } = words;
  const { target } = resolveNotificationDestination({
    item: item.source,
    catalog,
    access,
  });
  return (
    <span
      ref={actions}
      className="flex items-center justify-end gap-1 max-md:gap-0"
    >
      {hasDetail(words) ? (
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
        <span className={cn(ROW_BUTTON, 'max-md:hidden')} />
      )}
      <RowActions className="max-md:gap-0">
        {target ? (
          <RowViewAction
            label={m.row_actions_view_label({ name: title })}
            render={
              <button type="button" data-notification-open onClick={onOpen} />
            }
          />
        ) : (
          // Opens nothing: no eye, and the column still lines up.
          <span className="size-9 max-md:hidden" />
        )}
        {item.isUnread ? (
          <RowActionsMenu label={m.row_actions_menu_label({ name: title })}>
            <DropdownMenuItem
              className="min-h-11 md:min-h-0"
              onClick={() => {
                if (actions.current) onMarkRead(actions.current);
              }}
            >
              <MailOpen aria-hidden />
              {m.notification_mark_read()}
            </DropdownMenuItem>
          </RowActionsMenu>
        ) : (
          // Keeps the eyes in one column whether or not a row has its menu.
          <span
            className={cn('size-9 max-md:size-11', !target && 'max-md:hidden')}
          />
        )}
      </RowActions>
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
  const catalog = useNotificationCatalog();
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const { churchTimezone: timeZone } = useTimezone();
  const inbox = useNotificationInbox({ filters });
  // Under "Só não lidas", a row read here stays until the filters change: dimmed.
  const dimRead = filters.unread === true;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  // Below lg the time sits in the text, so the title and summary get its column's width.
  const isNarrow = !useMediaQuery(LG_MEDIA_QUERY);
  const columns = COLUMNS().filter(({ id }) => !isNarrow || id !== 'when');
  const rows = tableRows({ items: inbox.items, expanded });

  const open = (item: NotificationInboxItem) =>
    openNotification({
      item: item.source,
      catalog,
      access,
      markRead: inbox.markRead,
      navigate: (target) => navigate(target),
      onInbox: true,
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
    // A row that opens nothing has no eye: the first button left in it takes focus.
    const timer = setTimeout(() =>
      (
        pending.row.querySelector<HTMLElement>('[data-notification-open]') ??
        pending.row.querySelector<HTMLElement>('button')
      )?.focus(),
    );
    return () => clearTimeout(timer);
  }, [inbox.items]);
  const markRead = ({ item, actions }: MarkReadFromInput) => {
    // The menu took focus and goes with the row's unread state: the eye takes it next.
    const row = actions.closest('[role="row"], [role="listitem"]');
    if (row) readFocus.current = { id: item.id, row };
    inbox.markRead(item.id);
  };
  const buttons = (item: NotificationInboxItem) => (
    <RowButtons
      item={item}
      expanded={expanded.has(item.id)}
      onToggle={() => toggle(item)}
      onOpen={() => open(item)}
      onMarkRead={(actions) => markRead({ item, actions })}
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
        {/* One track no wider than the card: a long row scrolls the table instead of
            pushing the card's header and the row's buttons out of sight. */}
        <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-2">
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
                className="notification-table"
                columns={columns}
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
                  isNarrow,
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
                  const words = renderNotification({
                    item: item.source,
                    catalog,
                  });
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
                  const time = formatTimeOf({
                    value: item.source.createdAt,
                    timeZone,
                  });
                  if (column.id === 'when') {
                    return (
                      <span className="whitespace-nowrap text-muted-foreground text-sm tabular-nums">
                        {time}
                      </span>
                    );
                  }
                  if (column.id === 'actions') return buttons(item);
                  return (
                    <NotificationLine
                      words={words}
                      item={item}
                      onOpen={() => open(item)}
                      className="flex w-full max-w-4xl items-center gap-3"
                    >
                      <Title item={item} title={words.title} />
                      <NotificationNamePause />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                        {words.summary}
                      </span>{' '}
                      {isNarrow ? (
                        <span className="flex basis-full items-center gap-2 text-muted-foreground text-sm tabular-nums">
                          {time} <NotificationActionTag action={words.action} />
                        </span>
                      ) : (
                        <NotificationActionTag action={words.action} />
                      )}
                    </NotificationLine>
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
                  const words = renderNotification({
                    item: item.source,
                    catalog,
                  });
                  const isExpanded = expanded.has(item.id);
                  return (
                    <div
                      className={cn(
                        'surface-subtle grid gap-3 p-3',
                        dimRead && !item.isUnread && 'opacity-60',
                      )}
                    >
                      {/* A tap anywhere above the detail opens it, through the text's own button. */}
                      <div className="relative grid gap-1">
                        <div className="flex items-start gap-3">
                          <KindChip
                            category={
                              words.unknownKind
                                ? undefined
                                : item.source.category
                            }
                            unread={item.isUnread}
                            className="size-9!"
                          />
                          <NotificationText
                            item={item}
                            onOpen={() => open(item)}
                            className="grid flex-1 gap-1 after:absolute after:inset-0"
                          >
                            <Title item={item} title={words.title} wrap />
                            <NotificationNamePause />
                            <span className="text-pretty text-muted-foreground text-sm">
                              {words.summary}
                            </span>
                          </NotificationText>
                        </div>
                        {/* The time stands under the chip, the tag under the title. */}
                        <div className="-mr-2 -mb-2 flex flex-wrap items-center gap-x-3">
                          <span className="flex min-h-11 items-center gap-2 text-muted-foreground text-sm tabular-nums">
                            <span className="min-w-10">
                              {formatTimeOf({
                                value: item.source.createdAt,
                                timeZone,
                              })}
                            </span>
                            <NotificationActionTag action={words.action} />
                          </span>
                          {/* With no room beside the time, the buttons drop to a row of their own. */}
                          <fieldset
                            aria-label={m.notification_column_actions()}
                            className="relative ml-auto"
                          >
                            {buttons(item)}
                          </fieldset>
                        </div>
                      </div>
                      {isExpanded ? (
                        <div className="border-t pt-3">
                          <NotificationDetail item={item} />
                        </div>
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
