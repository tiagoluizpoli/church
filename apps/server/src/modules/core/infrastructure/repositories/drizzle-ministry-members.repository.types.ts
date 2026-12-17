import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { MinistryPersonList } from '../../domain/ministry-person-cursor';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleMinistryMembersRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ActiveMembershipInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export interface RolesOfInput {
  membershipIds: string[];
}

export type CandidateConditionsInput = ActiveMembershipInput;

export interface NameSearchInput {
  search?: string;
}

export interface AfterPositionInput {
  scope: MinistryPersonList;
  cursor?: string;
}

/** A row of a list paged by (name, member id). */
export interface NamePageRow {
  name: string;
  id: string;
}

export interface NamePageInput<T extends NamePageRow> {
  scope: MinistryPersonList;
  /** Up to `limit + 1` rows: one more says another page exists. */
  rows: T[];
  limit: number;
}

export interface NamePage<T extends NamePageRow> {
  page: T[];
  nextCursor?: string;
}
