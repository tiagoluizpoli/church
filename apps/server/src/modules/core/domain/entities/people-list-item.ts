import type { MinistryId } from '../branded-ids/ministry-id';
import type { UserId } from '../branded-ids/user-id';
import type { MinistryAccessLevel } from './ministry-membership';

/** The one optional capacity filter; capacities overlap, Admin is Church-wide. */
export const PEOPLE_ACCESS_OPTIONS = ['admin', 'leader', 'volunteer'] as const;
export type PeopleAccess = (typeof PEOPLE_ACCESS_OPTIONS)[number];

/** The reserved Ministry filter value: members in no visible Ministry. Never a Ministry id. */
export const NO_MINISTRY_FILTER = 'none';

/**
 * One Ministry's members, or {@link NO_MINISTRY_FILTER}: exactly the members
 * `counts.withoutMinistry` counts.
 */
export type PeopleMinistryFilter = MinistryId | typeof NO_MINISTRY_FILTER;

export interface PeopleListFilters {
  /** Trimmed case-insensitive literal substring of name or email. */
  search?: string;
  ministryId?: PeopleMinistryFilter;
  access?: PeopleAccess;
}

/** What the caller may see; decided by the application, enforced in the query itself. */
export type PeopleListScope =
  | { kind: 'church' }
  | { kind: 'ministries'; ministryIds: MinistryId[] };

export interface PeopleListMinistry {
  id: string;
  name: string;
  ministryAccessLevel: MinistryAccessLevel;
}

/** One Church Membership; `id` is the opaque Better Auth member id. */
export interface PeopleListItem {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  /** Only Ministries inside the caller's scope. */
  ministries: PeopleListMinistry[];
}

/**
 * Members in the caller's scope, unfiltered and cursor-independent. Admins, leaders and volunteers are counted independently and overlap (a person can be in several), so never sum or stack them into one 100% bar.
 */
export interface PeopleListCounts {
  total: number;
  admins: number;
  leaders: number;
  volunteers: number;
  withoutMinistry: number;
}

export interface PeopleListPage {
  items: PeopleListItem[];
  nextCursor?: string;
  counts: PeopleListCounts;
  options: { ministries: { id: string; name: string }[] };
}

export interface PersonDetailRole {
  id: string;
  name: string;
  archived: boolean;
}

/** One active Ministry Membership inside the caller's scope. */
export interface PersonDetailMinistry {
  membershipId: string;
  ministryId: string;
  ministryName: string;
  ministryAccessLevel: MinistryAccessLevel;
  /** A leader with no other active leader in the Ministry; demoting or removing leaves it leaderless. */
  isLastLeader: boolean;
  roles: PersonDetailRole[];
}

/** The member's Church access as a ChurchAdmin sees it. */
export interface PersonChurchAccess {
  accessLevel: 'member' | 'admin';
  /** The Church's Owner, who reads as `admin` and whose Church access nobody changes. */
  isOwner: boolean;
  /** The member is the caller: a demotion here removes the caller's own administration. */
  isSelf: boolean;
}

export interface PersonDetail {
  id: string;
  name: string;
  email: string;
  ministries: PersonDetailMinistry[];
  /** Active Ministries in the caller's scope the person holds no active membership in, by name then id. */
  addableMinistries: { id: string; name: string }[];
  /** An active Volunteer profile in another Church; that Church is never named. */
  volunteersInAnotherChurch: boolean;
  /** Admin scope only; omitted for leaders. */
  churchAccess?: PersonChurchAccess;
}

/** The stored detail with the member's User id, which the gatekeeper hints need and the response omits. */
export interface PersonDetailRecord extends PersonDetail {
  userId: UserId;
}

/** A card with its gatekeeper-derived action hints. */
export interface PersonDetailCard extends PersonDetailMinistry {
  canEditRoles: boolean;
  canEndMembership: boolean;
  canChangeMinistryAccess: boolean;
}

export interface PersonDetailView extends Omit<PersonDetail, 'ministries'> {
  ministries: PersonDetailCard[];
}
