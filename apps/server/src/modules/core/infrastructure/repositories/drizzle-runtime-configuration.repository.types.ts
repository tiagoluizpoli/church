import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleRuntimeConfigurationRepositoryInput {
  db: AnyDrizzleDb;
}
