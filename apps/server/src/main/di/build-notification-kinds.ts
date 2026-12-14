import { CoreNotificationKinds } from '../../application/core-notification-kinds';
import { NotificationKindRegistry } from '../../application/notification-kind-registry';
import { SchedulingNotificationKinds } from '../../application/scheduling-notification-kinds';
import type { OutboxKindRegistry } from '../../domain/contracts/application/church-notifier';
import type { BuildNotificationKindsInput } from './build-notification-kinds.types';

/** Every Module registers its own notification kinds; the drainer and the sinks only look them up. */
export function buildNotificationKinds({
  schedulingFacts,
  webBaseUrl,
  ...coreDependencies
}: BuildNotificationKindsInput): OutboxKindRegistry {
  const core = new CoreNotificationKinds({ ...coreDependencies, webBaseUrl });
  const scheduling = new SchedulingNotificationKinds({
    schedulingFacts,
    webBaseUrl,
  });
  return new NotificationKindRegistry({
    notificationKinds: [
      ...core.notificationKinds(),
      ...scheduling.notificationKinds(),
    ],
    emailMessageKinds: core.emailMessageKinds(),
  });
}
