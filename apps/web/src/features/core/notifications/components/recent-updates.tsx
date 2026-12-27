import { m } from '@church/i18n/messages';
import { Link, useNavigate } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { AllReadLine } from '@/features/core/notifications/components/all-read-line';
import { NotificationRow } from '@/features/core/notifications/components/notification-row';
import {
  useShownNotifications,
  useUnreadNotifications,
} from '@/features/core/notifications/hooks/use-unread-notifications';
import { openNotification } from '@/features/core/notifications/lib/notification-navigation';
import { notificationUnreadLabel } from '@/features/core/notifications/lib/notification-unread-label';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import { HomeWidget } from '@/shared/components/home-widget';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { pluralMessage } from '@/shared/utils/plural';

/** The newest few; the Notifications page has the rest. */
const SHOWN = 4;

/**
 * "O que mudou": the unread Notifications, as the bell shows them. What it
 * shows is fixed while Home is open; a row read here stays, dimmed, until
 * Home is left or reloaded. Nothing unread shrinks it to one line.
 */
export function RecentUpdatesWidget({ churchId, userId }: HomeSectionProps) {
  const navigate = useNavigate();
  const catalog = useNotificationCatalog();
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const unread = useUnreadNotifications({ churchId, userId });
  const rows = useShownNotifications({ items: unread.items, active: true });
  if (rows.length === 0 && !unread.isPending && !unread.isError) {
    return (
      <section className="surface-panel px-4">
        <AllReadLine
          text={m.home_updates_nothing_new()}
          linkText={m.home_updates_see_notifications()}
        />
      </section>
    );
  }
  const more = Math.max(rows.length, unread.unreadCount) - SHOWN;
  const count = unread.unreadCount;
  return (
    <HomeWidget
      title={m.home_updates_title()}
      icon={<Bell aria-hidden className="size-4" />}
      tone="notice"
      loading={rows.length === 0 && unread.isPending}
      error={
        rows.length === 0 && unread.isError
          ? {
              message: m.home_notifications_load_error(),
              retry: unread.refetch,
            }
          : undefined
      }
      action={
        <span className="flex items-center gap-3">
          {count > 0 ? (
            <Badge
              className="tabular-nums"
              aria-label={notificationUnreadLabel(count)}
            >
              {count}
            </Badge>
          ) : null}
          <Link
            to="/app/notifications"
            className="-my-3 inline-flex min-h-11 items-center underline"
          >
            {m.home_updates_see_all()}
          </Link>
        </span>
      }
    >
      <ul className="-mx-2 grid divide-y">
        {rows.slice(0, SHOWN).map((row) => (
          <li key={row.item.id}>
            <NotificationRow
              {...row}
              onOpen={() =>
                openNotification({
                  item: row.item,
                  catalog,
                  access,
                  markRead: unread.markRead,
                  navigate: (target) => navigate(target),
                })
              }
            />
          </li>
        ))}
        {more > 0 ? (
          <li className="px-2 pt-2.5 text-muted-foreground text-sm">
            {pluralMessage({
              count: more,
              one: () => m.home_updates_more_one(),
              other: () => m.home_updates_more_other({ count: more }),
            })}
          </li>
        ) : null}
      </ul>
    </HomeWidget>
  );
}
