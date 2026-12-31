import type {
  IInboxNotificationSink,
  InboxNotificationSinkDependencies,
  TagsOfInput,
} from './inbox-notification-sink.types';
import type {
  NotificationOwner,
  NotificationPayloadShape,
} from './notification';
import type { NotificationRepository } from './notification.repository';
import type { SinkDeliverInput, SinkOutcome } from './notifier.types';

/**
 * Writes the recipient's inbox row, keyed by the delivery: a replay keeps the
 * existing row, its frozen facts and its read state. The row carries the tags
 * its payload names, read once here at first delivery.
 */
export class InboxNotificationSink<
  TRecipient,
  TPayload extends NotificationPayloadShape,
  TTx,
> implements IInboxNotificationSink<TRecipient, TPayload>
{
  private readonly notificationRepository: NotificationRepository<
    TPayload,
    TTx
  >;
  private readonly tagsOf: (input: TagsOfInput<TPayload>) => string[];

  constructor({
    notificationRepository,
    tagsOf,
  }: InboxNotificationSinkDependencies<TPayload, TTx>) {
    this.notificationRepository = notificationRepository;
    this.tagsOf = tagsOf;
  }

  async deliver({
    address,
    deliveryId,
    claimToken,
    render,
  }: SinkDeliverInput<
    TRecipient,
    NotificationOwner,
    TPayload
  >): Promise<SinkOutcome> {
    const payload = render();
    await this.notificationRepository.create({
      recipientId: address.recipientId,
      scopeId: address.scopeId,
      payload,
      tags: this.tagsOf({ payload }),
      sourceOutboxId: deliveryId,
      claimToken,
    });
    return { status: 'delivered' };
  }
}
