import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleMinistryMembershipRepositoryInput {
  db: AnyDrizzleDb;
}

export interface InsertAddedVolunteerInput {
  db: AnyDrizzleDb;
  churchId: string;
  userId: string;
}

export interface DeleteFreshVolunteerInput {
  db: AnyDrizzleDb;
  churchId: string;
  volunteerId: string;
}

export interface HoldsAnyMembershipInput {
  db: AnyDrizzleDb;
  volunteerId: string;
}
