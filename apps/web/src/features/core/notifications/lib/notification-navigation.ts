import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import { notificationKindOf } from '@/features/core/notifications/lib/notification-kind';
import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type {
  NotificationDestination,
  NotificationDestinationInput,
  OpenNotificationInput,
} from '@/features/core/notifications/lib/notification-navigation.types';
import type { NotificationLink } from '@/shared/components/notification-catalog.types';

/**
 * Resolves a Notification to its destination from its kind and identifiers.
 * It never authorizes anything: the destination checks access itself. A kind
 * this build does not know falls back to the Notifications page; one whose
 * destination is `null` opens nothing.
 */
export function resolveNotificationDestination({
  item,
  catalog,
  access,
}: NotificationDestinationInput): NotificationDestination {
  const kind = notificationKindOf({ item, catalog });
  return kind
    ? { target: kind.destination({ ...item, access }), isFallback: false }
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
  access,
  markRead,
  navigate,
  onInbox = false,
}: OpenNotificationInput): void {
  if (item.readAt == null) markRead(item.id);
  const { target, isFallback } = resolveNotificationDestination({
    item,
    catalog,
    access,
  });
  // One that opens nothing is read in full on the Notifications page.
  if (target) navigate(target);
  else if (!onInbox) navigate({ to: '/app/notifications' });
  if (isFallback) toast.info(m.notification_open_unavailable());
}
