import type { IServedModule } from '@/modules/core/domain/contracts/application/served-module';
import { SchedulingServedModule } from '@/modules/scheduling/application/scheduling-served-module';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface BuildDrizzleServedModulesInput {
  db: AnyDrizzleDb;
}

/** The Modules Ministries serve, as the composition root injects them, built the same way for tests. */
export function buildDrizzleServedModules({
  db,
}: BuildDrizzleServedModulesInput): IServedModule[] {
  return [
    new SchedulingServedModule({
      repository: new DrizzleMinistrySchedulingSettingsRepository({ db }),
    }),
  ];
}
