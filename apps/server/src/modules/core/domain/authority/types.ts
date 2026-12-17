import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { RoleId } from '../branded-ids/role-id';
import type { UserId } from '../branded-ids/user-id';
import type { VolunteerId } from '../branded-ids/volunteer-id';
import type { MinistryAccessLevel } from '../entities/ministry-membership';
import type {
  CorePermission,
  CorePermissionCatalog,
  CorePermissionQuestion,
  CoreReachPermission,
} from '../permissions/core-access';

export const CHURCH_ACCESS_LEVEL_OPTIONS = ['member', 'admin'] as const;
export type ChurchAccessLevel = (typeof CHURCH_ACCESS_LEVEL_OPTIONS)[number];

/**
 * `manage` is the administrative/leadership capability over a scope.
 * `participate` is the capability to be the subject of a scope's own
 * activity (e.g. served, assigned, scheduled) — a Church Membership `admin`
 * override never grants it; only an actual Ministry Membership, or
 * being the resource's own owner, does. `access` is the plain Church Member
 * capability to use the Church's member-level features (e.g. one's own
 * Notification inbox): any current Church Membership, no Volunteer profile.
 */
export type AuthorityAction = 'manage' | 'participate' | 'access';

export interface ChurchMembershipFact {
  churchId: ChurchId;
  accessLevel: ChurchAccessLevel;
}

/** The one fact the Church-admin question reads: the caller's Church Access Level. */
export interface IsChurchAdminInput {
  accessLevel: ChurchAccessLevel;
}

export interface MinistryMembershipFact {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Read with the membership, so a led Ministry is named without its own lookup. */
  ministryName: string;
  accessLevel: MinistryAccessLevel;
  /**
   * Roles the Volunteer is qualified for within this Ministry. Never a
   * capability source for AuthorityService — Role is a function performed,
   * not an Access Level — carried here only because it is one of the
   * resolved facts callers hand in.
   */
  qualifiedRoleIds: RoleId[];
}

/**
 * Already-resolved domain facts about the caller. AuthorityService never
 * fetches these itself — the caller (a future infrastructure adapter)
 * resolves them from real repositories before invoking the service.
 */
export interface AuthorityActor {
  userId: UserId;
  /** The caller's own Volunteer profile in the active Church, if any. */
  volunteerId: VolunteerId | null;
  activeChurchId: ChurchId;
  churchMembership: ChurchMembershipFact | null;
  ministryMemberships: MinistryMembershipFact[];
}

export interface ChurchResource {
  type: 'church';
  churchId: ChurchId;
  ownerVolunteerId?: VolunteerId;
}

export interface MinistryResource {
  type: 'ministry';
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Present for a resource that belongs to one Volunteer (e.g. their own AvailabilityCheck). */
  ownerVolunteerId?: VolunteerId;
}

/**
 * One stored invitation being managed (resent, revoked): a Ministry
 * Invitation carries its Ministry and the stored Access Level it grants; a
 * Church/admin offer carries neither.
 */
export interface InvitationResource {
  type: 'invitation';
  churchId: ChurchId;
  ministryId?: MinistryId;
  ministryAccessLevel?: MinistryAccessLevel;
}

/** What a `manage` request does to one Ministry Membership; `add` creates it at the stated level. */
export type MinistryMembershipOperation =
  | 'add'
  | 'changeLevel'
  | 'editRoles'
  | 'endMembership';

/**
 * One Ministry Membership being managed, with the stored facts the rules are
 * target-aware about: whose it is and its current Ministry Access Level (for
 * an `add`, the level it is created at).
 */
export interface MinistryMembershipResource {
  type: 'ministryMembership';
  churchId: ChurchId;
  ministryId: MinistryId;
  subjectUserId: UserId;
  ministryAccessLevel: MinistryAccessLevel;
  operation: MinistryMembershipOperation;
}

export type AuthorityResource =
  | ChurchResource
  | MinistryResource
  | InvitationResource
  | MinistryMembershipResource;

export type AuthorityScope = 'function' | 'object';

export interface AuthorityRequest {
  actor: AuthorityActor;
  action: AuthorityAction;
  resource: AuthorityResource;
  scope?: AuthorityScope;
}

export type AuthorityDenyReason =
  | 'RESOURCE_NOT_FOUND'
  | 'OUTSIDE_SCOPE'
  | 'NO_CHURCH_MEMBERSHIP'
  | 'STALE_CHURCH_MEMBERSHIP'
  | 'CROSS_CHURCH_RESOURCE'
  | 'CONFLICTING_SCOPE'
  | 'INSUFFICIENT_ACCESS_LEVEL';

export type AuthorityDecision =
  | { allowed: true }
  | { allowed: false; reason: AuthorityDenyReason };

/**
 * What a refusal tells the caller about the record:
 * - `function`: they lack the permission (403);
 * - `object`: the record is hidden, as if it were missing (404);
 * - `withinMinistry`: 403 for a record of a Ministry they see, else hidden.
 */
export type PermissionScope = AuthorityScope | 'withinMinistry';

export interface HeldRolesInput {
  actor: AuthorityActor;
}

interface AskPermissionInput extends HeldRolesInput {
  catalog: CorePermissionCatalog;
}

export interface DecidePermissionInput extends AskPermissionInput {
  question: CorePermissionQuestion;
  /** `function` when left out. */
  scope?: PermissionScope;
}

export interface DecidePermissionAnywhereInput extends AskPermissionInput {
  permission: CorePermission;
}

export interface ResolveReachInput extends AskPermissionInput {
  permission: CoreReachPermission;
}

/** Every Ministry of the Church, or only the ones listed. */
export type MinistryReach =
  | { kind: 'church' }
  | { kind: 'ministries'; ministryIds: MinistryId[] };
