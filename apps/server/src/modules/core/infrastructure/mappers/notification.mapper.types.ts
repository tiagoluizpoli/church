import type { notification } from '@church/db';
import type { InferSelectModel } from 'drizzle-orm';
import type { InboxKinds } from '../../domain/notification-kinds';

export type NotificationRow = InferSelectModel<typeof notification>;

export interface MapNotificationInput {
  row: NotificationRow;
  /** Every Module's inbox kinds; a row of any other kind fails loudly. */
  inboxKinds: InboxKinds;
}
