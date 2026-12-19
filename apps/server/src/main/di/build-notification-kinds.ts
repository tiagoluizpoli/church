import type { BuildNotificationKindsInput } from './build-notification-kinds.types';
import { CoreNotificationKinds } from '@/modules/core/application/core-notification-kinds';
import { NotificationKindRegistry } from '@/modules/core/application/notification-kind-registry';
import type { OutboxKindRegistry } from '@/modules/core/domain/contracts/application/church-notifier';
import { SchedulingNotificationKinds } from '@/modules/scheduling/application/scheduling-notification-kinds';

/** Every Module registers its own notification kinds; the drainer and the sinks only look them up. */
export function buildNotificationKinds({
  churchModuleRepository,
  schedulingFacts,
  webBaseUrl,
  ...coreDependencies
}: BuildNotificationKindsInput): OutboxKindRegistry {
  const core = new CoreNotificationKinds({ ...coreDependencies, webBaseUrl });
  const scheduling = new SchedulingNotificationKinds({
    churchModuleRepository,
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
