import type { MinistrySchedulingSettingsRepository } from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleEventGroupRepositoryInput {
  db: AnyDrizzleDb;
  ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
}
