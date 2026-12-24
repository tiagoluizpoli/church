import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleSchedulingRetentionRepositoryInput {
  db: AnyDrizzleDb;
}
