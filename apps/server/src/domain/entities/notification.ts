import { Notification as InboxNotification } from '@lunalabs/notifications';
import type { ChurchId } from '../branded-ids/church-id';
import type { UserId } from '../branded-ids/user-id';
import type { NotificationPayload } from '../notification-kinds';

/** A member's own inbox: always both halves of the owner, never one alone. */
export interface NotificationOwner {
  userId: UserId;
  churchId: ChurchId;
}

/** A Church inbox notice: the package's Notification with the Church kinds. */
export const Notification = InboxNotification<NotificationPayload>;
export type Notification = InboxNotification<NotificationPayload>;
