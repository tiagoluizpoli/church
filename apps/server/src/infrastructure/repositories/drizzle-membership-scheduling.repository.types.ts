import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';

export interface DrizzleMembershipSchedulingRepositoryInput {
  db: AnyDrizzleDb;
}
