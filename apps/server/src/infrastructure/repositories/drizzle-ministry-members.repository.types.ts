import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleMinistryMembersRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ActiveMembershipInput {
  churchId: string;
  ministryId: string;
}

export interface RolesOfInput {
  membershipIds: string[];
}

export type CandidateConditionsInput = ActiveMembershipInput;
