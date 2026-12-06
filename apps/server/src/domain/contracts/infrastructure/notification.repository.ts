import type { NotificationId } from '../../branded-ids';
import type {
  Notification,
  NotificationOwner,
  NotificationPage,
} from '../../entities/notification';
import type { NotificationPayload } from '../../notification-kinds';
import type { TransactionContext } from './transaction-context';
import type {
  NotificationListFilters,
  NotificationMinistryOption,
} from '@/domain/contracts/application/notification-manager';

export interface CreateNotificationInput extends NotificationOwner {
  payload: NotificationPayload;
  /** The Ministries the payload names, each once; empty when none. */
  ministryIds: string[];
  sourceOutboxId: string;
  createdAt?: Date;
  tx?: TransactionContext;
}

export interface ListNotificationsInput
  extends NotificationOwner,
    NotificationListFilters {
  /** Opaque cursor from a previous page's `nextCursor`. */
  cursor?: string;
  limit: number;
  tx?: TransactionContext;
}

export interface ListNotificationMinistryOptionsInput
  extends NotificationOwner {
  tx?: TransactionContext;
}

export interface CountUnreadNotificationsInput extends NotificationOwner {
  tx?: TransactionContext;
}

export interface MarkNotificationReadInput extends NotificationOwner {
  notificationId: NotificationId;
  tx?: TransactionContext;
}

export interface MarkAllNotificationsReadInput extends NotificationOwner {
  tx?: TransactionContext;
}

export interface NotificationRepository {
  /** Idempotent on `sourceOutboxId`: a replay returns the existing row untouched. */
  create(input: CreateNotificationInput): Promise<Notification>;
  /** Filters and orders in the query, so the cursor holds under any filter. */
  list(input: ListNotificationsInput): Promise<NotificationPage>;
  /** The owner's named Ministries that still exist, by current name then id. */
  listMinistryOptions(
    input: ListNotificationMinistryOptionsInput,
  ): Promise<NotificationMinistryOption[]>;
  /** Counts the whole inbox, not only loaded pages. */
  countUnread(input: CountUnreadNotificationsInput): Promise<number>;
  /** False when the owner has no such Notification; the first read Instant is kept on repeats. */
  markRead(input: MarkNotificationReadInput): Promise<boolean>;
  markAllRead(input: MarkAllNotificationsReadInput): Promise<number>;
}
