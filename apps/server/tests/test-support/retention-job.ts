import { appConfig } from '@church/app-config';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { buildRetentionDeletionShares } from '@/main/di/retention-deletion-shares';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import type { IModuleRetentionDeletionShare } from '@/modules/core/domain/contracts/application/module-retention-share';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { DrizzleSchedulingRetentionRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-retention.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { buildBillIssuer } from '@/tests/test-support/bill-issuer';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';

export interface BuildRetentionJobInput {
  /** Every line the job writes, info and error alike, in order. */
  logged: string[];
  /** The registered shares: the app's unless a test plants another list. */
  shares?: readonly IModuleRetentionDeletionShare[];
}

/** `modules.retain-off-data` as the composition root builds it, apart from Timed work's claim. */
export function buildRetentionJob({
  logged,
  shares,
}: BuildRetentionJobInput): RetainOffModuleDataJob {
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const notifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity: nullChurchIdentity,
    schemas: billingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const billingAudienceRepository = new DrizzleBillingAudienceRepository({
    db,
  });
  const moduleTrialRepository = new DrizzleModuleTrialRepository({ db });
  const churchModuleRepository = new DrizzleChurchModuleRepository({ db });
  return new RetainOffModuleDataJob({
    churchModuleRepository,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    billing: new BillingModuleSwitch({
      authorityManager: {
        decidePermission: async () => ({ allowed: true }),
      } as never,
      churchRepository: new DrizzleChurchRepository({ db }),
      memberCountRepository: new DrizzleMemberCountRepository({ db }),
      moduleTrialRepository,
      priceTableRepository: new DrizzlePriceTableRepository({ db }),
      termsRepository: new DrizzleTermsRepository({ db }),
      billingAudienceRepository,
      notifications,
      billIssuer: buildBillIssuer({ switchableModules: ['scheduling'] }),
      billingStanding: buildBillingStanding(),
      churchModuleRepository,
      courtesyRepository: new DrizzleCourtesyRepository({ db }),
      config: appConfig,
    }),
    shares:
      shares ??
      buildRetentionDeletionShares({
        schedulingRetentionRepository: new DrizzleSchedulingRetentionRepository(
          { db },
        ),
        outboxRepository,
      }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    policy: appConfig.moduleRetention,
    logInfo: (line) => logged.push(line),
    logError: (line) => logged.push(`error: ${line}`),
  });
}
