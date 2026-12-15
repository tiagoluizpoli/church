import type { ChurchId, MinistryId } from '../../domain/branded-ids';
import type { MinistrySchedulingSettingsChanges } from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleMinistrySchedulingSettingsRepositoryInput {
  db: AnyDrizzleDb;
}

export interface SaveMinistrySchedulingSettingsInput {
  client: AnyDrizzleDb;
  churchId: ChurchId;
  ministryId: MinistryId;
  changes: MinistrySchedulingSettingsChanges;
}
