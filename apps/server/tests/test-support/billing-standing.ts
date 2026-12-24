import { BillingStanding } from '@/modules/billing/application/billing-standing';
import { DrizzleGraceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-grace.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';

/** Billing's overdue rule on the test database, as the composition root builds it. */
export const buildBillingStanding = () =>
  new BillingStanding({
    graceRepository: new DrizzleGraceRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
  });
