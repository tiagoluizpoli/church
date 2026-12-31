import { m } from '@church/i18n/messages';
import { notificationKindOf } from '@/features/core/notifications/lib/notification-kind';
import type { NotificationOfInput } from '@/features/core/notifications/lib/notification-kind.types';
import type { RenderedNotification } from '@/features/core/notifications/lib/notification-render.types';

/**
 * Words for a Notification, from the Module that owns its kind. A kind this
 * build does not know yet (a later Flow, or a stale client) stays readable.
 */
export function renderNotification({
  item,
  catalog,
}: NotificationOfInput): RenderedNotification {
  const kind = notificationKindOf({ item, catalog });
  if (!kind) {
    return {
      title: m.notification_unknown_title(),
      summary: m.notification_unknown_body(),
      details: [],
      unknownKind: true,
    };
  }
  const words = kind.words(item);
  const action = item.needsAction ? kind.action?.() : undefined;
  return action ? { ...words, action } : words;
}
