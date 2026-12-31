import type { Instant } from '@lunalabs/time';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { UserId } from '../branded-ids/user-id';
import type { MinistryAccessLevel } from './ministry-membership';
import type { PersonOwnershipTransfer } from './ownership-transfer';

/**
 * The one optional capacity filter; capacities overlap. Owner, Admin and
 * Finance are Church-wide Access Roles, the others a Ministry Access Level.
 */
export const PEOPLE_ACCESS_OPTIONS = [
  'owner',
  'admin',
  'finance',
  'leader',
  'volunteer',
] as const;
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
  /** An Admin grant; never the Owner. */
  isAdmin: boolean;
  isOwner: boolean;
  isFinance: boolean;
  /** Only Ministries the caller may see. */
  ministries: PeopleListMinistry[];
}

/**
 * Members in the caller's scope, unfiltered and cursor-independent. Admins, Finance, leaders and volunteers are counted independently and overlap (a person can be in several), so never sum or stack them into one 100% bar.
 */
export interface PeopleListCounts {
  total: number;
  admins: number;
  finance: number;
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
  /** When they were made leader; null for a volunteer, or when nobody knows. */
  leaderSince: Instant | null;
  roles: PersonDetailRole[];
}

/** A Church-wide Access Role held, of any Module, as stored. */
export interface HeldChurchRole {
  role: string;
  /** When it was given; null when nobody knows. */
  since: Instant | null;
}

/** The same with what the caller may do with it. */
export interface PersonChurchRole extends HeldChurchRole {
  /** The caller may take it away, or drop it on their own page. */
  canTakeAway: boolean;
}

/** The person's Church access as stored. */
export interface PersonChurchAccessRecord {
  accessLevel: 'member' | 'admin';
  /** The Church's Owner, who reads as `admin` and whose Owner role nobody gives or takes away. */
  isOwner: boolean;
  /** The person is the caller: taking a role away is dropping it. */
  isSelf: boolean;
  /** Every Church-wide Access Role held. */
  churchRoles: readonly HeldChurchRole[];
}

/** The same with what the caller may give and take away. */
export interface PersonChurchAccess
  extends Omit<PersonChurchAccessRecord, 'churchRoles'> {
  /** The caller gives Access Roles in this Church, even if none to this person. */
  canGiveRoles: boolean;
  roles: PersonChurchRole[];
  /** The Church-wide Access Roles the caller may give this person now. */
  givableRoles: string[];
  ownershipTransfer: PersonOwnershipTransfer;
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
}

/** The stored detail with the member's User id, which the gatekeeper hints need and the response omits. */
export interface PersonDetailRecord extends PersonDetail {
  userId: UserId;
  /** For the manager, which decides who is told of it. */
  churchAccess: PersonChurchAccessRecord;
}

/** A card with its gatekeeper-derived action hints. */
export interface PersonDetailCard extends PersonDetailMinistry {
  canEditRoles: boolean;
  canEndMembership: boolean;
  canChangeMinistryAccess: boolean;
  /** The person is the caller, leads here and may step down. */
  canDropLeadership: boolean;
}

export interface PersonDetailView extends Omit<PersonDetail, 'ministries'> {
  ministries: PersonDetailCard[];
  /** For a caller who gives roles, or a person who may drop one of their own; the key is left out for anyone else. */
  churchAccess?: PersonChurchAccess;
}
