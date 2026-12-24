import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface GoneRowsInput {
  db: AnyDrizzleDb;
  churchId: ChurchId;
  /** An Event whose end is at or before it has ended. */
  endedBy: Date;
}

export interface DrizzleSchedulingRetentionRepositoryInput {
  db: AnyDrizzleDb;
}
