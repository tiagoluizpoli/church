import type { AnyDrizzleDb } from './drizzle-db.types';

export interface InsertMinistryMembershipInput {
  db: AnyDrizzleDb;
  churchId: string;
  ministryId: string;
  volunteerId: string;
  ministryAccessLevel: 'leader' | 'volunteer';
  /** A direct add by someone else: its undo window, kept until undone. */
  undo?: MinistryMembershipUndoColumns;
}

export interface MinistryMembershipUndoColumns {
  undoKey: string;
  undoEndsAt: Date;
  undoActorId: string;
  undoRemovesVolunteer: boolean;
}

export interface GrantMinistryMembershipRolesInput {
  db: AnyDrizzleDb;
  churchId: string;
  ministryMembershipId: string;
  roleIds: string[];
}
