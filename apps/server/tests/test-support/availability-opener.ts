import { DbAvailabilityOpener } from '@/application/db-availability-opener';
import type { IAvailabilityOpener } from '@/domain/contracts/application/availability-opener';
import { DrizzleAvailabilityCheckRepository } from '@/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/infrastructure/repositories/drizzle-cycle.repository';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { DrizzleMinistryRepository } from '@/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryParticipationRepository } from '@/infrastructure/repositories/drizzle-ministry-participation.repository';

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
