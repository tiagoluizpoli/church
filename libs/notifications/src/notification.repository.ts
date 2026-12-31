import type { CalendarDay } from '@lunalabs/time';
import type {
  Notification,
  NotificationOwner,
  NotificationPage,
  NotificationPayloadShape,
} from './notification';
import type { NotificationId } from './notification-id';

/** Narrows the list; each filter left out keeps every row. */
export interface NotificationListFilters {
  /** Only rows with no read Instant. */
  unread?: boolean;
  /** Only rows of these kinds. */
  kinds?: readonly string[];
  /** Only rows carrying this tag, among others or alone. */
  tag?: string;
  /** Calendar days in `timeZone`, inclusive, matched against when the row was created. */
  from?: CalendarDay;
  to?: CalendarDay;
  /** The scope's IANA timezone the `from`/`to` days are read in; needed with either. */
  timeZone?: string;
}

export interface CreateNotificationInput<TPayload, TTx>
  extends NotificationOwner {
  payload: TPayload;
  /** The tags the payload names, each once; empty when none. */
  tags: string[];
  sourceOutboxId: string;
  /** The source row's claim: refused once the row's worker lost it. */
  claimToken: string;
  createdAt?: Date;
  tx?: TTx;
}

export interface ListNotificationsInput<TTx>
  extends NotificationOwner,
    NotificationListFilters {
  /** Opaque cursor from a previous page's `nextCursor`. */
  cursor?: string;
  limit: number;
  tx?: TTx;
}

export interface CountUnreadNotificationsInput<TTx> extends NotificationOwner {
  tx?: TTx;
}

export interface MarkNotificationReadInput<TTx> extends NotificationOwner {
  notificationId: NotificationId;
  tx?: TTx;
}

export interface MarkAllNotificationsReadInput<TTx> extends NotificationOwner {
  tx?: TTx;
}

/** The inbox's storage, implemented by the app over its own table. */
export interface NotificationRepository<
  TPayload extends NotificationPayloadShape,
  TTx,
> {
  /** Idempotent on `sourceOutboxId`: a replay returns the existing row untouched. */
  create(
    input: CreateNotificationInput<TPayload, TTx>,
  ): Promise<Notification<TPayload>>;
  /** Filters and orders in the query, so the cursor holds under any filter. */
  list(input: ListNotificationsInput<TTx>): Promise<NotificationPage<TPayload>>;
  /** Counts the whole inbox, not only loaded pages. */
  countUnread(input: CountUnreadNotificationsInput<TTx>): Promise<number>;
  /** False when the owner has no such Notification; the first read Instant is kept on repeats. */
  markRead(input: MarkNotificationReadInput<TTx>): Promise<boolean>;
  markAllRead(input: MarkAllNotificationsReadInput<TTx>): Promise<number>;
}
