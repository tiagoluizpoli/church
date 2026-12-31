import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DbAvailabilityOpener } from '@/modules/scheduling/application/db-availability-opener';
import type { IAvailabilityOpener } from '@/modules/scheduling/domain/contracts/application/availability-opener';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface BuildDrizzleAvailabilityOpenerInput {
  db: AnyDrizzleDb;
}

/** The availability opener the composition root injects, built the same way for tests. */
export function buildDrizzleAvailabilityOpener({
  db,
}: BuildDrizzleAvailabilityOpenerInput): IAvailabilityOpener {
  return new DbAvailabilityOpener({
    availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({ db }),
    participationRepository: new DrizzleMinistryParticipationRepository({ db }),
    cycleRepository: new DrizzleCycleRepository({ db }),
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    churchRepository: new DrizzleChurchRepository({ db }),
  });
}
