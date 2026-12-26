import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface SelectServingMinistryIdsInput {
  db: AnyDrizzleDb;
  churchId: string;
  ministryIds: string[];
}

export interface StopAskedForInput {
  /** The outer query's Ministry id column. */
  ministryId: AnyPgColumn;
}
