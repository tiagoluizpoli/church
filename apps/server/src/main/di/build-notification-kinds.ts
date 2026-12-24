import type { BuildNotificationKindsInput } from './build-notification-kinds.types';
import { deletedPersonName } from './deleted-person-name';
import { BillingNotificationKinds } from '@/modules/billing/application/billing-notification-kinds';
import { CoreNotificationKinds } from '@/modules/core/application/core-notification-kinds';
import { NotificationKindRegistry } from '@/modules/core/application/notification-kind-registry';
import type { OutboxKindRegistry } from '@/modules/core/domain/contracts/application/church-notifier';
import { SchedulingNotificationKinds } from '@/modules/scheduling/application/scheduling-notification-kinds';

/** Every Module registers its own notification kinds; the drainer and the sinks only look them up. */
export function buildNotificationKinds({
  churchModuleRepository,
  schedulingFacts,
  webBaseUrl,
  billingAudienceRepository,
  platformSettingsRepository,
  billingStanding,
  chargeRepository,
  billNoticeRepository,
  authorityManager,
  ...coreDependencies
}: BuildNotificationKindsInput): OutboxKindRegistry {
  const core = new CoreNotificationKinds({
    ...coreDependencies,
    webBaseUrl,
    deletedName: deletedPersonName(coreDependencies.config),
  });
  const billing = new BillingNotificationKinds({
    churchRepository: coreDependencies.churchRepository,
    billingAudienceRepository,
    churchModuleRepository,
    platformSettingsRepository,
    billingStanding,
    chargeRepository,
    billNoticeRepository,
    emailPreparer: coreDependencies.emailPreparer,
    defaultLocale: coreDependencies.config.defaultLocale,
    webBaseUrl,
    authorityManager,
  });
  const scheduling = new SchedulingNotificationKinds({
    churchModuleRepository,
    schedulingFacts,
    webBaseUrl,
  });
  return new NotificationKindRegistry({
    notificationKinds: [
      ...core.notificationKinds(),
      ...scheduling.notificationKinds(),
      ...billing.notificationKinds(),
    ],
    emailMessageKinds: [
      ...core.emailMessageKinds(),
      ...billing.emailMessageKinds(),
    ],
  });
}
