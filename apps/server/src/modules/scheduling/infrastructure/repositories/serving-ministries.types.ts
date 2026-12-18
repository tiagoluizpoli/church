import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface SelectServingMinistryIdsInput {
  db: AnyDrizzleDb;
  churchId: string;
  ministryIds: string[];
}
