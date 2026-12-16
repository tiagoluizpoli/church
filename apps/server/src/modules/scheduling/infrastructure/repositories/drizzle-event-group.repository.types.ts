import type { MinistrySchedulingSettingsRepository } from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleEventGroupRepositoryInput {
  db: AnyDrizzleDb;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
}
