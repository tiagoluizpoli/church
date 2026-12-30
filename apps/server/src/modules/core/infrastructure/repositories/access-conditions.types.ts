import type { ministry } from '@church/db';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/** A person: their id, or the column of the caller's row that names them. */
export type UserRef = string | AnyPgColumn<{ data: string; name: 'user_id' }>;

/** A Church: its id, or the column of the caller's row that names it. */
export type ChurchRef =
  | string
  | AnyPgColumn<{ data: string; name: 'church_id' }>
  | AnyPgColumn<{ data: string; name: 'organization_id' }>;

/** A Ministry: its id, or the column of the caller's row that names it. */
export type MinistryRef =
  | string
  | typeof ministry.id
  | AnyPgColumn<{ data: string; name: 'ministry_id' }>;

export interface ChurchGrantConditionInput {
  userId: UserRef;
  churchId: ChurchRef;
}

/** A Church-wide grant as JSON carries it: `since` is an instant, null when nobody knows it. */
export interface HeldChurchGrant {
  role: string;
  since: string | null;
}

export interface ChurchRoleConditionInput extends ChurchGrantConditionInput {
  roles: string[];
}

export interface MinistryLeaderConditionInput {
  userId: UserRef;
  churchId: ChurchRef;
  ministryId: MinistryRef;
}

export interface LeadershipConditionInput extends MinistryLeaderConditionInput {
  evenArchived: boolean;
}
