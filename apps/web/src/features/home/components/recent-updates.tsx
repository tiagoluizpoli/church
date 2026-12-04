import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatRecency, parseInstant } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import { HomeWidget } from '@/features/home/components/home-widget';
import type { KindLook } from '@/features/home/components/my-serving-section.types';
import { notificationQueryKey } from '@/features/notifications/lib/notification-cache';
import { resolveNotificationDestination } from '@/features/notifications/lib/notification-navigation';
import { renderNotification } from '@/features/notifications/lib/notification-render';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { notificationsApi } from '@/utils/api-instances';

/** An icon and colour per kind of notification, so the list scans at a glance. */
function kindLook(kind: string): KindLook {
  switch (kind) {
    case 'schedule_published':
    case 'schedule_updated':
      return { Icon: CalendarCheck2, tone: 'agenda' };
    case 'availability_opened':
    case 'availability_reminder':
      return { Icon: CalendarClock, tone: 'answer' };
    case 'swap_request':
    case 'swap_request_answered':
      return { Icon: ArrowLeftRight, tone: 'time' };
    case 'event_cancelled':
      return { Icon: CalendarX2, tone: 'answer' };
    default:
      return { Icon: Bell, tone: 'notice' };
  }
}

/** The newest few; the Notifications page has the rest. */
const SHOWN = 4;

/**
 * "O que mudou": the newest notifications in the volunteer's own words (a
 * schedule published or changed, a swap answered, an event cancelled), each
 * opening where it points. The same read as the bell, so no extra request.
 */
export function RecentUpdatesWidget({ churchId, userId }: HomeSectionProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const query = useQuery({
    queryKey: notificationQueryKey({ churchId, userId }),
    queryFn: () => notificationsApi.getNotifications(),
  });
  const items = (query.data?.items ?? []).slice(0, SHOWN);
  const unread = query.data?.unreadCount ?? 0;
  return (
    <HomeWidget
      title={m.home_updates_title()}
      icon={<Bell aria-hidden className="size-4" />}
      tone="notice"
      loading={query.isPending}
      error={
        query.isError
          ? { message: m.home_load_error(), retry: () => query.refetch() }
          : undefined
      }
      action={
        <span className="flex items-center gap-3">
          {unread > 0 ? <Badge className="tabular-nums">{unread}</Badge> : null}
          <Link
            to="/app/notifications"
            className="-my-3 inline-flex min-h-11 items-center underline"
          >
            {m.home_updates_see_all()}
          </Link>
        </span>
      }
    >
      <ul className="grid divide-y">
        {items.map((item) => {
          const { title, body } = renderNotification(item);
          const { target } = resolveNotificationDestination(item);
          const isUnread = item.readAt == null;
          const { Icon, tone } = kindLook(item.kind);
          return (
            <li key={item.id}>
              <Link
                {...target}
                className="radius-control -mx-2 flex min-h-14 gap-3 px-2 py-2.5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span
                  aria-hidden
                  className="dash-chip relative size-9 shrink-0"
                  data-tone={tone}
                >
                  <Icon className="size-4" />
                  {isUnread ? (
                    <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />
                  ) : null}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className={cn('text-sm', isUnread && 'font-semibold')}>
                    {title}
                  </span>
                  <span className="line-clamp-2 text-pretty text-muted-foreground text-sm">
                    {body}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatRecency({
                      instant: parseInstant({ value: item.createdAt }),
                      timeZone,
                      locale: getLocale(),
                    })}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeWidget>
  );
}
