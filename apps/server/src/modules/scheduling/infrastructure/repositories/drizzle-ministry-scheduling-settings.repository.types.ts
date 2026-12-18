import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleMinistrySchedulingSettingsRepositoryInput {
  db: AnyDrizzleDb;
}

/** Scheduling's part of a Ministry as its row stores it. */
export interface MinistrySchedulingPartRow {
  stopRequestedAt: Date | null;
  prepMinutes: number;
  wrapUpMinutes: number;
}
