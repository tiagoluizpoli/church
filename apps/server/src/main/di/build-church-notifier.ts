import {
  EmailNotificationSink,
  InboxNotificationSink,
  Notifier,
} from '@lunalabs/notifications';
import { notificationMinistryIds } from './notification-kinds';
import { AnsweringNotificationRepository } from '@/modules/core/application/answering-notification-repository';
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
    // A kind's answer to its stored row runs in the row's transaction.
    notificationRepository: new AnsweringNotificationRepository({
      notificationRepository,
      unitOfWork,
      kinds,
    }),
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
