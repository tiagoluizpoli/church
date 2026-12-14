import type {
  NotificationOwner,
  NotificationPayloadShape,
} from './notification';
import type { NotificationRepository } from './notification.repository';
import type { NotificationSink } from './notifier.types';

export interface TagsOfInput<TPayload> {
  payload: TPayload;
}

export interface InboxNotificationSinkDependencies<
  TPayload extends NotificationPayloadShape,
  TTx,
> {
  notificationRepository: NotificationRepository<TPayload, TTx>;
  /** The tags a notice's payload names, stored with the row for filtering. */
  tagsOf: (input: TagsOfInput<TPayload>) => string[];
}

/** The inbox channel: its address is the owner the row is written for. */
export interface IInboxNotificationSink<TRecipient, TPayload>
  extends NotificationSink<TRecipient, NotificationOwner, TPayload> {}
