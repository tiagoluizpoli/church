import { fromDate } from '@lunalabs/time';
import { Notification } from '../../domain/entities/notification';
import type { NotificationPayload } from '../../domain/notification-kinds';
import type { MapNotificationInput } from './notification.mapper.types';

/** Re-validates the persisted kind/data boundary so a corrupt row fails loudly. */
export function mapNotification({
  row,
  inboxKinds,
}: MapNotificationInput): Notification {
  const schema = inboxKinds.dataSchemas[row.kind];
  if (!schema) {
    throw new Error(`Unknown Notification kind ${row.kind}`);
  }
  const payload: NotificationPayload = {
    kind: row.kind,
    data: schema.parse(row.data),
  };

  return new Notification({
    props: {
      ...payload,
      recipientId: row.userId,
      scopeId: row.churchId,
      sourceOutboxId: row.sourceOutboxId,
      readAt: row.readAt ? fromDate({ date: row.readAt }) : undefined,
    },
    id: row.id,
    createdAt: row.createdAt,
  });
}
