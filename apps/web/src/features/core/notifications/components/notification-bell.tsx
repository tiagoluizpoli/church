import { m } from '@church/i18n/messages';
import { Link, useNavigate } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { MobileDrawer } from '@/components/mobile-drawer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { AllReadLine } from '@/features/core/notifications/components/all-read-line';
import type {
  BellListProps,
  UnreadBadgeProps,
} from '@/features/core/notifications/components/notification-bell.types';
import { NotificationRow } from '@/features/core/notifications/components/notification-row';
import {
  useShownNotifications,
  useUnreadNotifications,
} from '@/features/core/notifications/hooks/use-unread-notifications';
import type { ShownNotification } from '@/features/core/notifications/hooks/use-unread-notifications.types';
import { openNotification } from '@/features/core/notifications/lib/notification-navigation';
import { notificationUnreadLabel } from '@/features/core/notifications/lib/notification-unread-label';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

function BellList({
  rows,
  isPending,
  isError,
  onRetry,
  onOpen,
  onLeave,
}: BellListProps) {
  if (rows.length === 0) {
    if (isPending) return <Skeleton className="h-16 w-full" />;
    if (isError) {
      return (
        <div className="grid justify-items-center gap-2 py-2 text-sm">
          <p>{m.notification_load_error()}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-9"
            onClick={onRetry}
          >
            {m.notification_retry()}
          </Button>
        </div>
      );
    }
    return (
      <AllReadLine
        text={m.notification_bell_all_read()}
        linkText={m.home_updates_see_all()}
        onLeave={onLeave}
      />
    );
  }
  return (
    <div className="grid">
      <ul className="grid max-h-[min(32rem,65vh)] overflow-y-auto overscroll-contain">
        {rows.map((row) => (
          <li key={row.item.id}>
            <NotificationRow {...row} onOpen={() => onOpen(row)} />
          </li>
        ))}
      </ul>
      <Link
        to="/app/notifications"
        onClick={onLeave}
        className="flex min-h-11 items-center justify-center border-t font-medium text-primary text-sm hover:underline"
      >
        {m.home_updates_see_all()}
      </Link>
    </div>
  );
}

function UnreadBadge({ count }: UnreadBadgeProps) {
  if (count === 0) return null;
  return (
    <Badge className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center px-1 text-xs tabular-nums">
      {count}
    </Badge>
  );
}

/**
 * The bell: unread Notifications only. What it shows is fixed when it opens;
 * a row read meanwhile stays, dimmed, until it closes.
 */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const navigate = useNavigate();
  const catalog = useNotificationCatalog();
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const callerScope = useCallerCapabilitiesScope();
  const userId = callerScope?.userId;
  const scope =
    userId && callerScope
      ? { userId, churchId: callerScope.churchId }
      : undefined;
  const unread = useUnreadNotifications(scope);
  const rows = useShownNotifications({ items: unread.items, active: open });
  const close = () => setOpen(false);
  const openRow = ({ item }: ShownNotification) => {
    close();
    openNotification({
      item,
      catalog,
      access,
      markRead: unread.markRead,
      navigate: (target) => navigate(target),
    });
  };
  const label =
    unread.unreadCount > 0
      ? m.notification_bell_label_unread({
          unread: notificationUnreadLabel(unread.unreadCount),
        })
      : m.notification_bell_label();
  const list = (
    <BellList
      rows={rows}
      isPending={unread.isPending}
      isError={unread.isError}
      onRetry={unread.refetch}
      onOpen={openRow}
      onLeave={close}
    />
  );

  if (!isDesktop) {
    return (
      <>
        <button
          type="button"
          aria-label={label}
          onClick={() => setOpen(true)}
          className="radius-icon relative flex h-11 w-11 items-center justify-center border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Bell className="h-5 w-5" />
          <UnreadBadge count={unread.unreadCount} />
        </button>
        <MobileDrawer
          open={open}
          onOpenChange={setOpen}
          title={m.notification_bell_label()}
          description={m.notification_bell_description()}
        >
          {list}
        </MobileDrawer>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        className="radius-icon relative flex h-8 w-8 items-center justify-center border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <Bell className="h-4 w-4" />
        <UnreadBadge count={unread.unreadCount} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-0 p-2">
        <PopoverTitle className="px-2 pt-1 pb-2 font-semibold text-xs">
          {m.notification_bell_label()}
        </PopoverTitle>
        {list}
      </PopoverContent>
    </Popover>
  );
}
