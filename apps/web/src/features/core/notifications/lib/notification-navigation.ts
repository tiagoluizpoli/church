import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import { notificationKindOf } from '@/features/core/notifications/lib/notification-kind';
import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type {
  NotificationDestination,
  OpenNotificationInput,
} from '@/features/core/notifications/lib/notification-navigation.types';
import type { NotificationLink } from '@/shared/components/notification-catalog.types';

/**
 * Resolves a Notification to its destination from its kind and identifiers.
 * It never authorizes anything: the destination checks access itself. A kind
 * with no destination falls back to the Notifications page.
 */
export function resolveNotificationDestination({
  item,
  catalog,
}: NotificationOfInput): NotificationDestination {
  const kind = notificationKindOf({ item, catalog });
  return kind
    ? { target: kind.destination(item), isFallback: false }
    : { target: { to: '/app/notifications' }, isFallback: true };
}

/** The lines of a Notification that each open a place of their own. */
export function resolveNotificationLinks({
  item,
  catalog,
}: NotificationOfInput): NotificationLink[] {
  return notificationKindOf({ item, catalog })?.links?.(item) ?? [];
}

/**
 * Opens a Notification from a list (bell, Home, the Notifications page): marks
 * it read if unread, then goes to its destination, or says why it could not.
 */
export function openNotification({
  item,
  catalog,
  markRead,
  navigate,
}: OpenNotificationInput): void {
  if (item.readAt == null) markRead(item.id);
  const { target, isFallback } = resolveNotificationDestination({
    item,
    catalog,
  });
  navigate(target);
  if (isFallback) toast.info(m.notification_open_unavailable());
}
