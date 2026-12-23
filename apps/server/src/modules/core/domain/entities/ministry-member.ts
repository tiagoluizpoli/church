import type { MinistryAccessLevel } from './ministry-membership';
import type { PersonDetailRole } from './people-list-item';

export interface MinistryMembersFilters {
  /** Trimmed case-insensitive literal substring of name or email. */
  search?: string;
  level?: MinistryAccessLevel;
  /** Only members whose membership holds this Role. */
  roleId?: string;
}

/** One active Ministry Membership; `id` is the opaque Church Membership id the people screens use. */
export interface MinistryMember {
  id: string;
  name: string;
  email: string;
  /** The row is the caller. */
  isSelf: boolean;
  ministryAccessLevel: MinistryAccessLevel;
  /** The membership's Roles, archived ones flagged, ordered by name then id. */
  roles: PersonDetailRole[];
}

/** The whole Ministry's active members, ignoring the filters and the cursor. */
export interface MinistryMembersCounts {
  total: number;
  leaders: number;
  volunteers: number;
}

/** The Ministry workspace header: who serves there and its active structure. */
export interface MinistrySummaryCounts {
  leaders: number;
  volunteers: number;
  /** Active (not archived) Sectors. */
  sectors: number;
  /** Active (not archived) Roles. */
  roles: number;
  /** Active Roles no active member holds, so nobody can be scheduled in them. */
  rolesWithoutMembers: number;
}

export interface MinistryMembersPage {
  items: MinistryMember[];
  nextCursor?: string;
  counts: MinistryMembersCounts;
}

/** A Church Member with no active Ministry Membership in the Ministry; `id` is the Church Membership id. */
export interface MinistryCandidate {
  id: string;
  name: string;
  email: string;
  /** The row is the caller. */
  isSelf: boolean;
  /** Holds an active Volunteer profile in another Church, which is never named. */
  volunteersInAnotherChurch: boolean;
  /** The Account photo's address; null without one. */
  photoUrl: string | null;
}

export interface MinistryCandidatesPage {
  items: MinistryCandidate[];
  nextCursor?: string;
  /** Whether anyone at all could be added, whatever the search and cursor. */
  hasCandidates: boolean;
}
