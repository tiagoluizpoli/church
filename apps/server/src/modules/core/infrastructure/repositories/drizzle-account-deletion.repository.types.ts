import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleAccountDeletionRepositoryInput {
  db: AnyDrizzleDb;
}

export interface AsIdInput {
  column: AnyPgColumn;
}

export interface PersonIdsInput {
  db: AnyDrizzleDb;
  userId: string;
}

export interface StripDetailsInput {
  db: AnyDrizzleDb;
  /** Their Church Membership, Ministry Membership and Volunteer profile IDs. */
  personIds: string[];
}
