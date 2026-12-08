import type { ChurchId, UndoKey } from '../../domain/branded-ids';
import type { UndoAddTarget } from '../../domain/contracts/infrastructure/ministry-membership.repository';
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

export interface RestoreReopenedChecksInput {
  db: AnyDrizzleDb;
  churchId: ChurchId;
  target: UndoAddTarget;
  /** The add's `undoKey`, its audit's correlation id. */
  correlationId: UndoKey;
  changedAt: Date;
}
