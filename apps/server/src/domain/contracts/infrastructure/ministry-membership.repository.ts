import type { Instant } from '@church/time';
import type {
  AvailabilityCheckId,
  ChurchId,
  MinistryId,
  RoleId,
  UndoKey,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type {
  MinistryAccessLevel,
  MinistryMembershipStatus,
} from '../../entities/ministry-membership';
import type { PersonDetailRole } from '../../entities/people-list-item';
import type { UpcomingMembershipAssignment } from '../../upcoming-membership-assignments';
import type { TransactionContext } from './transaction-context';
import type { UndoWindow } from '@/domain/contracts/application/undo-window';

export interface LockMembershipTargetInput {
  churchId: ChurchId;
  /** Church Membership id. */
  memberId: string;
  /** Ministry Membership id. */
  membershipId: string;
  tx: TransactionContext;
}

/** The locked chain Church Member → active Volunteer profile → Ministry Membership, ended or not. */
export interface MembershipTarget {
  memberId: string;
  membershipId: string;
  subjectUserId: UserId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  ministryAccessLevel: MinistryAccessLevel;
  /** `inactive` once ended; only an active membership changes. */
  status: MinistryMembershipStatus;
  /** Every Role held, archived ones included. */
  roleIds: RoleId[];
}

/** Which Assignments a change would strand: every one of the Membership, or only those for some Roles (none when empty). */
export type UpcomingAssignmentScope =
  | { kind: 'membership' }
  | { kind: 'roles'; roleIds: RoleId[] };

export interface ListUpcomingMembershipAssignmentsInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  scope: UpcomingAssignmentScope;
  at: Instant;
  tx: TransactionContext;
}

export interface FindMembershipMinistryInput {
  churchId: ChurchId;
  /** Ministry Membership id, possibly malformed. */
  membershipId: string;
  tx: TransactionContext;
}

export interface ApplyMembershipRolesInput {
  churchId: ChurchId;
  target: MembershipTarget;
  addedRoleIds: RoleId[];
  removedRoleIds: RoleId[];
  tx: TransactionContext;
}

/** The Availability Checks a Role change withdrew or reopened, for its audit. */
export interface MembershipCheckChanges {
  withdrawnCheckIds: AvailabilityCheckId[];
  reopenedCheckIds: AvailabilityCheckId[];
}

export interface SaveMembershipRolesInput extends ApplyMembershipRolesInput {
  actorId: UserId;
  correlationId: string;
  changedAt: Date;
  checks: MembershipCheckChanges;
}

export interface EndMembershipInput {
  churchId: ChurchId;
  actorId: UserId;
  target: MembershipTarget;
  correlationId: string;
  changedAt: Date;
  tx: TransactionContext;
}

export interface SaveMembershipAccessInput extends SaveMembershipRolesInput {
  accessLevel: MinistryAccessLevel;
  /** Whether the Role set differs, so the audit carries both facts. */
  rolesChanged: boolean;
}

export interface ListMembershipRolesInput {
  churchId: ChurchId;
  membershipId: string;
  tx: TransactionContext;
}

export interface FindMembershipStandingInput {
  churchId: ChurchId;
  membershipId: string;
}

/** A membership's level and held Role names as they stand now. */
export interface MembershipStanding {
  ministryAccessLevel: MinistryAccessLevel;
  /** By name, then id. */
  roleNames: string[];
}

export interface LockAddTargetInput {
  churchId: ChurchId;
  /** Church Membership id. */
  memberId: string;
  ministryId: MinistryId;
  tx: TransactionContext;
}

/** The locked facts an add to one Ministry is decided on. */
export interface AddTarget {
  memberId: string;
  subjectUserId: UserId;
  /** The active Volunteer profile in this Church, locked; absent when the add must create one. */
  volunteerId?: VolunteerId;
  ministryId: MinistryId;
  ministryName: string;
  /** The User holds an active Volunteer profile in a different Church. */
  volunteersInAnotherChurch: boolean;
  /** The profile already holds an active Ministry Membership in the Ministry. */
  alreadyMember: boolean;
}

export interface AddMembershipInput {
  churchId: ChurchId;
  actorId: UserId;
  target: AddTarget;
  accessLevel: MinistryAccessLevel;
  /** Active Roles of the Ministry, already share-locked. */
  roleIds: RoleId[];
  /** An add by someone else: the window the actor may undo it in, kept on the membership. */
  undo?: UndoWindow;
  tx: TransactionContext;
}

export interface SaveAddInput {
  churchId: ChurchId;
  actorId: UserId;
  target: AddTarget;
  /** The membership `addMembership` made. */
  membershipId: string;
  accessLevel: MinistryAccessLevel;
  roleIds: RoleId[];
  correlationId: string;
  changedAt: Date;
  /** Earlier checks the availability opener moved onto it and reopened. */
  reopenedChecks: ReopenedCheck[];
  tx: TransactionContext;
}

/** A check moved from the Volunteer's ended membership and reopened. */
export interface ReopenedCheck {
  checkId: AvailabilityCheckId;
  fromMinistryMembershipId: string;
}

export interface LockUndoAddTargetInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Ministry Membership id. */
  membershipId: string;
  tx: TransactionContext;
}

/** What an undo of a direct add may take back, as the add kept it on the membership. */
export interface AddUndo {
  window: UndoWindow;
  /** Who made the add: the only one who may undo it. */
  actorId: UserId;
  /** The add created the Volunteer profile. */
  removesVolunteer: boolean;
}

/** The locked chain of a membership an undo targets, with the add's undo facts when it has them. */
export interface UndoAddTarget extends MembershipTarget {
  /** Absent for a self-add, a membership not made by a direct add, or one already undone. */
  undo?: AddUndo;
}

export interface RemoveUndoneAddInput {
  churchId: ChurchId;
  actorId: UserId;
  target: UndoAddTarget;
  /** The add's `undoKey`, shared by both audit rows. */
  correlationId: UndoKey;
  changedAt: Date;
  tx: TransactionContext;
}

/**
 * Ministry Membership writes for People. Every method runs in the caller's
 * transaction after the Church lock (`ChurchAccessRepository.lockChurch`).
 */
export interface MinistryMembershipRepository {
  /**
   * Resolves and locks the target chain, profile then membership (the
   * Volunteer Transfer order), or undefined when any link is missing,
   * mismatched, retired, in an archived Ministry or another Church. An
   * ended membership is returned with its status so the caller can refuse it.
   */
  lockTarget(
    input: LockMembershipTargetInput,
  ): Promise<MembershipTarget | undefined>;
  /**
   * Active (`draft`/`pending`) Assignments of the Volunteer in the
   * Ministry on non-cancelled Events whose end is after `at`, unique and
   * ordered by Shift start then Assignment id.
   */
  listUpcomingMembershipAssignments(
    input: ListUpcomingMembershipAssignmentsInput,
  ): Promise<UpcomingMembershipAssignment[]>;
  /**
   * The Ministry of a membership in a live Ministry, read without a lock (a
   * membership never changes Ministry): what a caller needs to lock the
   * Schedules before the membership. Undefined when unknown or archived.
   */
  findMinistryId(
    input: FindMembershipMinistryInput,
  ): Promise<MinistryId | undefined>;
  /** Applies a Role difference, with no audit: `saveRoles` or `saveAccess` writes it. */
  applyRoles(input: ApplyMembershipRolesInput): Promise<void>;
  /**
   * Writes the one `ministry_roles_changed` audit of a Role difference
   * already applied, with the checks it withdrew and reopened.
   */
  saveRoles(input: SaveMembershipRolesInput): Promise<void>;
  /**
   * Ends the membership at `changedAt`, keeping its Role rows, withdraws its
   * actionable Availability Checks in non-past Cycles and writes the one
   * `ministry_membership_ended` audit, which records the withdrawn check ids.
   */
  endMembership(input: EndMembershipInput): Promise<void>;
  /**
   * Applies the level and writes the one `ministry_access_changed` audit,
   * which carries any Role difference (already applied through `applyRoles`)
   * with the checks it withdrew and reopened.
   */
  saveAccess(input: SaveMembershipAccessInput): Promise<void>;
  /**
   * For an add: resolves the Church Member and locks, in order, their active
   * Volunteer profile in this Church (when they hold one) and the live
   * Ministry (SHARE, so an archive waits). Undefined for an unknown Church
   * Member, or a missing, archived or foreign Ministry.
   */
  lockAddTarget(input: LockAddTargetInput): Promise<AddTarget | undefined>;
  /**
   * Creates the Volunteer profile when the target has none, then a fresh
   * active Ministry Membership with its Roles. Returns the membership id.
   * Losing the one-active-profile race to another Church throws
   * `VolunteersInAnotherChurchError`.
   */
  addMembership(input: AddMembershipInput): Promise<string>;
  /** Writes the add's one `ministry_membership_added` audit, once its checks are settled. */
  saveAdd(input: SaveAddInput): Promise<void>;
  /**
   * For an undo of an add: locks, in order, the Volunteer profile and the
   * Ministry Membership of this Ministry (both FOR UPDATE: the undo may
   * delete them). Undefined when the membership is unknown, deleted, of
   * another Ministry or Church.
   */
  lockUndoAddTarget(
    input: LockUndoAddTargetInput,
  ): Promise<UndoAddTarget | undefined>;
  /**
   * Puts each check the add reopened from an earlier membership (as its
   * audit recorded) back there, withdrawn with its answers. Then deletes the
   * membership with its Roles, Teams and remaining Availability Checks,
   * then the Volunteer profile when the add created it and it holds no other
   * membership, and writes the one `ministry_membership_add_undone` audit.
   */
  removeUndoneAdd(input: RemoveUndoneAddInput): Promise<void>;
  /** The held Roles in the detail card shape, by name. */
  listRoles(input: ListMembershipRolesInput): Promise<PersonDetailRole[]>;
  /**
   * A plain read, outside any transaction, for a Notification's delivery:
   * the membership's level and Role names, ended or not. Undefined when it
   * is unknown in this Church.
   */
  findStanding(
    input: FindMembershipStandingInput,
  ): Promise<MembershipStanding | undefined>;
}
