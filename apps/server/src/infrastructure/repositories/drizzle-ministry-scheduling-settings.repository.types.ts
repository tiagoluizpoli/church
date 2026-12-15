import type { DefaultDirection } from '../../domain/entities/ministry';
import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleMinistrySchedulingSettingsRepositoryInput {
  db: AnyDrizzleDb;
}

export interface MinistrySchedulingSettingsChanges {
  defaultDirection?: DefaultDirection;
  eventGroupCatchAllName?: string | null;
}

export interface SaveMinistrySchedulingSettingsInput {
  client: AnyDrizzleDb;
  churchId: string;
  ministryId: string;
  changes: MinistrySchedulingSettingsChanges;
}
