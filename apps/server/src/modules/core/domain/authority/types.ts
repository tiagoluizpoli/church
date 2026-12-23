import type { PermissionDeclaration } from '@lunalabs/permissions';
import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { RoleId } from '../branded-ids/role-id';
import type { UserId } from '../branded-ids/user-id';
import type { VolunteerId } from '../branded-ids/volunteer-id';
import type { MinistryAccessLevel } from '../entities/ministry-membership';
import type { ModulesOn } from '../module-state.types';
import type { CorePermissionQuestion } from '../permissions/core-access';
import type {
  AskedCatalog,
  AskedQuestion,
  SentCatalog,
} from '../permissions/permission-question';

export const CHURCH_ACCESS_LEVEL_OPTIONS = ['member', 'admin'] as const;
export type ChurchAccessLevel = (typeof CHURCH_ACCESS_LEVEL_OPTIONS)[number];

export interface ChurchMembershipFact {
  churchId: ChurchId;
  /** The caller's own Church Member id, the one the person routes take. */
  memberId: string;
  /** The Access Roles granted for the whole Church, by name, of any Module. */
  accessRoles: readonly string[];
  /**
   * The Church's Modules that are on, by the prefix of their permissions
   * (`scheduling`). A Module with no record is off; Core and Billing are always
   * on and never listed (ADR-0023).
   */
  modulesOn: ModulesOn;
  /**
   * Those of them that are locked: read-only, their `change` permissions
   * refused before they are asked (spec #1552).
   */
  modulesLocked: ModulesOn;
  /** Those of them with a Lock waiting for a running time block. */
  modulesLockWaiting: ModulesOn;
}

/** The one fact the Church-admin question reads: the caller's Church Access Level. */
export interface IsChurchAdminInput {
  accessLevel: ChurchAccessLevel;
}

export interface MinistryMembershipFact {
  churchId: ChurchId;
  ministryId: MinistryId;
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

export type AuthorityDenyReason =
  | 'RESOURCE_NOT_FOUND'
  | 'OUTSIDE_SCOPE'
  | 'NO_CHURCH_MEMBERSHIP'
  | 'STALE_CHURCH_MEMBERSHIP'
  | 'CROSS_CHURCH_RESOURCE'
  | 'CONFLICTING_SCOPE'
  | 'INSUFFICIENT_ACCESS_LEVEL'
  /** The permission's Module is off in the Active Church. */
  | 'MODULE_OFF'
  /** A `change` permission of a Module that is locked in the Active Church. */
  | 'MODULE_LOCKED';

export type AuthorityDecision =
  | { allowed: true }
  | { allowed: false; reason: AuthorityDenyReason };

/**
 * What a refusal tells the caller about the record:
 * - `function`: they lack the permission (403);
 * - `object`: the record is hidden, as if it were missing (404);
 * - `withinMinistry`: 403 for a record of a Ministry they see, else hidden.
 */
export type PermissionScope = 'function' | 'object' | 'withinMinistry';

export interface HeldRolesInput {
  actor: AuthorityActor;
}

export interface IsPermissionOnInput {
  actor: AuthorityActor;
  permission: string;
}

export interface IsPermissionLockedInput extends IsPermissionOnInput {
  /** As its Module declares it; one the catalog doesn't know isn't locked. */
  declaration: PermissionDeclaration | undefined;
}

export interface FindRefusalBeforeAskingInput extends IsPermissionOnInput {
  /** Every Module's permissions by name, for whether this one is a `change`. */
  permissions: ReadonlyMap<string, PermissionDeclaration>;
}

export interface SentAccessOfInput<TQuestion extends AskedQuestion>
  extends HeldRolesInput {
  catalog: SentCatalog<TQuestion>;
}

export interface AccessOfInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends HeldRolesInput {
  catalog: AskedCatalog<TQuestion>;
}

export interface DecidePermissionInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends HeldRolesInput {
  /** Holds Core's permissions too: a refusal's reason asks one. */
  catalog: AskedCatalog<TQuestion | CorePermissionQuestion>;
  question: TQuestion;
  /** `function` when left out. */
  scope?: PermissionScope;
}

export interface DecidePermissionAnywhereInput<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> extends AccessOfInput<TQuestion> {
  permission: TQuestion['permission'];
}
