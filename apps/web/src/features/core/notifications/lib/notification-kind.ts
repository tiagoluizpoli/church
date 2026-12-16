import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import type { NotificationKind } from '@/shared/components/notification-catalog.types';

/**
 * The Module's entry for a Notification's kind, or none for a kind this build
 * does not know (a later Flow, or a stale client).
 */
export function notificationKindOf({
  item,
  catalog,
}: NotificationOfInput):
  | NotificationKind<GetNotifications200ItemsItem>
  | undefined {
  const kinds: Partial<
    Record<string, NotificationKind<GetNotifications200ItemsItem>>
  > = catalog.kinds;
  return Object.hasOwn(kinds, item.kind) ? kinds[item.kind] : undefined;
}
