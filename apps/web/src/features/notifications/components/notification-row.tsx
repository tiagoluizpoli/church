import { m } from '@church/i18n/messages';
import { ArrowRight } from 'lucide-react';
import type { NotificationRowProps } from '@/features/notifications/components/notification-row.types';
import { renderNotification } from '@/features/notifications/lib/notification-render';
import { notificationWhen } from '@/features/notifications/lib/notification-when';
import { cn } from '@/lib/utils';
import { KindChip } from '@/shared/components/kind-chip';
import { useTimezone } from '@/shared/hooks/use-timezone';

/**
 * The bell's and Home's row: chip, title and summary (two lines each), then
 * when it arrived and the verb tag. The whole row opens it.
 */
export function NotificationRow({ item, read, onOpen }: NotificationRowProps) {
  const { churchTimezone: timeZone } = useTimezone();
  const { title, summary, action, unknownKind } = renderNotification(item);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'radius-control flex min-h-11 w-full gap-3 px-2 py-2.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
        read && 'opacity-60',
      )}
    >
      <KindChip
        category={unknownKind ? undefined : item.category}
        unread={!read}
        className="size-9!"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        {read ? null : (
          <span className="sr-only">{`${m.notification_unread_badge()}: `}</span>
        )}
        <span
          className={cn(
            'line-clamp-2 text-foreground text-sm',
            read ? 'font-medium' : 'font-semibold',
          )}
        >
          {title}
        </span>
        <span className="line-clamp-2 text-pretty text-muted-foreground text-sm">
          {summary}
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
          {notificationWhen({ value: item.createdAt, timeZone })}
          {action ? (
            <span className="radius-control inline-flex h-6 shrink-0 items-center gap-1 bg-primary/10 px-2 font-semibold text-primary text-xs">
              {action}
              <ArrowRight aria-hidden className="size-3" />
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
