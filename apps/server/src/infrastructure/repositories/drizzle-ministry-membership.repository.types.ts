import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleMinistryMembershipRepositoryInput {
  db: AnyDrizzleDb;
}

export interface InsertAddedVolunteerInput {
  db: AnyDrizzleDb;
  churchId: string;
  userId: string;
}

export interface HoldsAnyMembershipInput {
  db: AnyDrizzleDb;
  volunteerId: string;
}
