import type { Instant } from '@church/time';
import type { MinistryMembershipOperation } from '../../authority/types';
import type {
  ChurchId,
  MinistryId,
  RoleId,
  UndoKey,
  UserId,
} from '../../branded-ids';
import type { MinistryAccessLevel } from '../../entities/ministry-membership';
import type { PersonDetailRole } from '../../entities/people-list-item';
import type { IAuthorityManager } from './authority-manager';
import type { IAvailabilityOpener } from './availability-opener';
import type { IChurchNotifications } from './church-notifications';
import type {
  IUndoWindows,
  UndoWindow,
} from '@/domain/contracts/application/undo-window';
import type { ChurchAccessRepository } from '@/domain/contracts/infrastructure/church-access.repository';
import type {
  MembershipTarget,
  MinistryMembershipRepository,
  UpcomingAssignmentScope,
} from '@/domain/contracts/infrastructure/ministry-membership.repository';
import type { RoleRepository } from '@/domain/contracts/infrastructure/role.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';

export interface SetMinistryRolesRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id. */
  memberId: string;
  /** Ministry Membership id. */
  membershipId: string;
  /** The complete set; omitted Roles are removals. */
  roleIds: RoleId[];
}

export interface EndMinistryMembershipRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id. */
  memberId: string;
  /** Ministry Membership id. */
  membershipId: string;
  /** The remover's optional note to the person, already trimmed; empty means none. */
  message?: string;
}

export interface MinistryMembershipEnded {
  memberId: string;
  membershipId: string;
  status: 'inactive';
  leftAt: Instant;
  changed: true;
}

export type EndMinistryMembershipOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | ({ kind: 'applied' } & MinistryMembershipEnded);

export interface ChangeMinistryAccessRequest
  extends Omit<SetMinistryRolesRequest, 'roleIds'> {
  accessLevel: MinistryAccessLevel;
  /** The complete replacement set; omitted keeps the held Roles. */
  roleIds?: RoleId[];
}

export interface MinistryMembershipChange {
  memberId: string;
  membershipId: string;
  ministryAccessLevel: MinistryAccessLevel;
  roles: PersonDetailRole[];
  changed: boolean;
}

/** `forbidden` is a refusal inside the caller's visible scope; `not-found` hides the target. */
export type MinistryMembershipOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | ({ kind: 'applied' } & MinistryMembershipChange);

export interface AddToMinistryRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** The target's Church Membership id. */
  memberId: string;
  ministryId: MinistryId;
  accessLevel: MinistryAccessLevel;
  /** At least one at `volunteer` level; duplicates count once. */
  roleIds: RoleId[];
}

export interface AddedMinistry {
  id: string;
  name: string;
}

/** The fresh membership an add created. */
export interface MinistryMembershipAdded {
  memberId: string;
  membershipId: string;
  ministry: AddedMinistry;
  ministryAccessLevel: MinistryAccessLevel;
  roles: PersonDetailRole[];
  /** The person was told by a Notification: false for a self-add. */
  notificationPending: boolean;
  /**
   * An add by someone else: until `endsAt` the actor may undo it (UI:
   * Desfazer) and the Notification is held. Null for a self-add.
   */
  undoWindow: UndoWindow | null;
}

export type AddToMinistryOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | ({ kind: 'applied' } & MinistryMembershipAdded);

export interface UndoMinistryAddRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  ministryId: MinistryId;
  /** The Ministry Membership the add created. */
  membershipId: string;
  /** The `undoKey` the add answered with. */
  undoKey: UndoKey;
}

export type UndoMinistryAddOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'applied' };

/**
 * The one boundary for Ministry Membership changes: Church lock, locked
 * target, fresh authority, rules, Assignment guard, write and audit in one
 * transaction. Typed refusals throw `InvalidMinistryRoleError`,
 * `MinistryRoleRequiredError`, `MinistryMembershipInactiveError` or
 * `UpcomingAssignmentsError`; an add also `AlreadyMinistryMemberError` and
 * `VolunteersInAnotherChurchError`; an undo `UndoWindowClosedError`.
 */
export interface IMinistryMembershipManager {
  /**
   * Adds a Church Member to a Ministry at once, with no invitation
   * (ADR-0019), creating their Volunteer profile when they have none. An
   * ended membership is never reopened: the add is a fresh one.
   */
  addToMinistry(input: AddToMinistryRequest): Promise<AddToMinistryOutcome>;
  /**
   * Takes back an add by someone else within its undo window: deletes the
   * membership, its Roles and the Volunteer profile the add created, and
   * cancels the held Notification, which is never sent. Only the actor who
   * made the add (`forbidden` otherwise); an ended window, another key or a
   * self-add throw `UndoWindowClosedError`; an upcoming Assignment that
   * already needs the membership throws `UpcomingAssignmentsError`.
   */
  undoAdd(input: UndoMinistryAddRequest): Promise<UndoMinistryAddOutcome>;
  setMinistryRoles(
    input: SetMinistryRolesRequest,
  ): Promise<MinistryMembershipOutcome>;
  /** Ends the membership, withdrawing its actionable Availability Checks; refused while an upcoming Assignment needs it. */
  endMinistryMembership(
    input: EndMinistryMembershipRequest,
  ): Promise<EndMinistryMembershipOutcome>;
  /** Level, and optionally the complete Role set, in one transaction and one audit. */
  changeMinistryAccess(
    input: ChangeMinistryAccessRequest,
  ): Promise<MinistryMembershipOutcome>;
}

export interface DbMinistryMembershipManagerDependencies {
  authorityManager: IAuthorityManager;
  churchAccessRepository: ChurchAccessRepository;
  membershipRepository: MinistryMembershipRepository;
  roleRepository: RoleRepository;
  availabilityOpener: IAvailabilityOpener;
  notifications: IChurchNotifications;
  undoWindows: IUndoWindows;
  unitOfWork: UnitOfWork;
}

export interface LockAndAuthorizeInput {
  churchId: ChurchId;
  actorId: UserId;
  memberId: string;
  membershipId: string;
  operation: MinistryMembershipOperation;
  tx: TransactionContext;
}

export type LockAndAuthorizeResult =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'authorized'; target: MembershipTarget };

export interface GuardUpcomingAssignmentsInput {
  churchId: ChurchId;
  target: MembershipTarget;
  /** Removed Roles, or the whole membership when it ends. */
  scope: UpcomingAssignmentScope;
  /** The operation's one Instant, also its write and audit time. */
  at: Instant;
  tx: TransactionContext;
}

export interface SettleMembershipChecksInput {
  churchId: ChurchId;
  /** The changed membership, its Roles already saved. */
  target: MembershipTarget;
  tx: TransactionContext;
}

export interface LockGrantableRolesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  addedRoleIds: RoleId[];
  tx: TransactionContext;
}

export interface RoleDifferenceInput {
  held: RoleId[];
  requested: ReadonlySet<RoleId>;
}
