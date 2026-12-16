import {
  EmailNotificationSink,
  InboxNotificationSink,
  Notifier,
} from '@lunalabs/notifications';
import { notificationMinistryIds } from './notification-kinds';
import { registerChurchSinks } from '@/modules/core/application/church-notifier';
import type {
  BuildChurchNotifierInput,
  ChurchNotifier,
} from '@/modules/core/domain/contracts/application/church-notifier';

/** The Church's Notifier over its email and inbox sinks. */
export function buildChurchNotifier({
  config,
  churchRepository,
  notificationRepository,
  outboxRepository,
  emailSender,
  unitOfWork,
  kinds,
}: BuildChurchNotifierInput): ChurchNotifier {
  const { emailIdempotencyRetentionMs } = config.outbox;
  const emailSink = new EmailNotificationSink({
    emailSender,
    outboxRepository,
    unitOfWork,
    emailIdempotencyRetentionMs,
  });
  const inboxSink = new InboxNotificationSink({
    notificationRepository,
    // The tags are the Ministries the notice names.
    tagsOf: notificationMinistryIds,
  });
  const sinks = registerChurchSinks({
    config,
    churchRepository,
    emailSink,
    inboxSink,
    kinds,
  });
  return new Notifier({ sinks });
}
