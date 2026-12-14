import { NotFoundError } from '@lunalabs/building-blocks';
import { now, toDate } from '@lunalabs/time';
import { RoleId } from '../domain/branded-ids';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IAvailabilityOpener } from '../domain/contracts/application/availability-opener';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type {
  AddToMinistryOutcome,
  AddToMinistryRequest,
  ChangeMinistryAccessRequest,
  DbMinistryMembershipManagerDependencies,
  EndMinistryMembershipOutcome,
  EndMinistryMembershipRequest,
  GuardUpcomingAssignmentsInput,
  IMinistryMembershipManager,
  LockAndAuthorizeInput,
  LockAndAuthorizeResult,
  LockGrantableRolesInput,
  MinistryMembershipOutcome,
  RoleDifferenceInput,
  SetMinistryRolesRequest,
  SettleMembershipChecksInput,
  UndoMinistryAddOutcome,
  UndoMinistryAddRequest,
} from '../domain/contracts/application/ministry-membership-manager';
import type { IUndoWindows } from '../domain/contracts/application/undo-window';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  MembershipCheckChanges,
  MinistryMembershipRepository,
} from '../domain/contracts/infrastructure/ministry-membership.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import { AlreadyMinistryMemberError } from '../domain/errors/already-ministry-member';
import { InvalidMinistryRoleError } from '../domain/errors/invalid-ministry-role';
import { MinistryMembershipInactiveError } from '../domain/errors/ministry-membership-inactive';
import { MinistryRoleRequiredError } from '../domain/errors/ministry-role-required';
import { UndoWindowClosedError } from '../domain/errors/undo-window-closed';
import { UpcomingAssignmentsError } from '../domain/errors/upcoming-assignments';
import { VolunteersInAnotherChurchError } from '../domain/errors/volunteers-in-another-church';

/** Compares sets: order and duplicate ids never make a change. */
function roleDifference({ held, requested }: RoleDifferenceInput) {
  const heldSet = new Set(held);
  return {
    addedRoleIds: [...requested].filter((id) => !heldSet.has(id)),
    removedRoleIds: held.filter((id) => !requested.has(id)),
  };
}

/**
 * Every Ministry Membership change of one Church runs behind the Church lock
 * that Church access changes take, then locks its target chain in the
 * Volunteer Transfer order, so the actor's authority, the target facts and
 * the Assignment guard are all read fresh after any wait.
 *
 * Lock order: Church (NO KEY UPDATE) → Volunteer profile → Ministry
 * Membership (both NO KEY UPDATE) → newly granted Roles (SHARE). An add
 * locks the Ministry (SHARE) where a change locks the membership.
 *
 * An add, and a Roles or level change, settle the membership's Availability
 * Checks through the availability opener, so they take its locks first:
 * Church → Ministry (SHARE) → every Schedule of the Ministry in a Cycle not
 * past (Cycle id order) → Volunteer profile → Ministry Membership → Roles.
 * Ask and Publish take the Schedule lock before any membership lock, and an
 * Assignment its participation lock before its membership share lock, so
 * holding the Schedules first never waits on them in the other order.
 */
export class DbMinistryMembershipManager implements IMinistryMembershipManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly membershipRepository: MinistryMembershipRepository;
  private readonly roleRepository: RoleRepository;
  private readonly availabilityOpener: IAvailabilityOpener;
  private readonly notifications: IChurchNotifications;
  private readonly undoWindows: IUndoWindows;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    authorityManager,
    churchAccessRepository,
    membershipRepository,
    roleRepository,
    availabilityOpener,
    notifications,
    undoWindows,
    unitOfWork,
  }: DbMinistryMembershipManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.membershipRepository = membershipRepository;
    this.roleRepository = roleRepository;
    this.availabilityOpener = availabilityOpener;
    this.notifications = notifications;
    this.undoWindows = undoWindows;
    this.unitOfWork = unitOfWork;
  }

  addToMinistry({
    churchId,
    actorId,
    memberId,
    ministryId,
    accessLevel,
    roleIds,
  }: AddToMinistryRequest): Promise<AddToMinistryOutcome> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      // The opener's Schedule locks come before the profile's (class comment).
      try {
        await this.availabilityOpener.lockMinistrySchedules({
          churchId,
          ministryId,
          tx,
        });
      } catch (error) {
        if (error instanceof NotFoundError) return { kind: 'not-found' };
        throw error;
      }
      const target = await this.membershipRepository.lockAddTarget({
        churchId,
        memberId,
        ministryId,
        tx,
      });
      if (!target) return { kind: 'not-found' };
      const decision =
        await this.authorityManager.decideManageMinistryMembership({
          churchId,
          userId: actorId,
          target: {
            ministryId,
            subjectUserId: target.subjectUserId,
            ministryAccessLevel: accessLevel,
            operation: 'add',
          },
          tx,
        });
      if (!decision.allowed) {
        // A refused level inside the actor's visible scope is 403; anything else hides it.
        return decision.reason === 'INSUFFICIENT_ACCESS_LEVEL'
          ? { kind: 'forbidden' }
          : { kind: 'not-found' };
      }
      if (target.alreadyMember) throw new AlreadyMinistryMemberError();
      // Only the person can start a Volunteer Transfer (ADR-0019).
      if (!target.volunteerId && target.volunteersInAnotherChurch) {
        throw new VolunteersInAnotherChurchError();
      }

      const granted = [...new Set(roleIds)];
      if (accessLevel === 'volunteer' && granted.length === 0) {
        throw new MinistryRoleRequiredError();
      }
      await this.lockGrantableRoles({
        churchId,
        ministryId,
        addedRoleIds: granted,
        tx,
      });
      // Every add can be undone (Desfazer) within the window. Anyone else is
      // told once it ends without an undo; adding yourself tells nobody.
      const notificationPending = target.subjectUserId !== actorId;
      const undoWindow = this.undoWindows.start();
      const added = {
        churchId,
        actorId,
        target,
        accessLevel,
        roleIds: granted,
        tx,
      };
      const membershipId = await this.membershipRepository.addMembership({
        ...added,
        undo: undoWindow,
      });
      // A join opens or reopens the check but never sends availability_opened.
      const { schedules } = await this.availabilityOpener.open({
        churchId,
        ministryId: target.ministryId,
        ministryMembershipIds: [membershipId],
        path: 'settle',
        tx,
      });
      await this.membershipRepository.saveAdd({
        ...added,
        membershipId,
        // An undo's audit shares it, so the two rows read as one story.
        correlationId: undoWindow.undoKey,
        changedAt: toDate({ instant: now() }),
        // The undo puts these back on the membership they came from.
        reopenedChecks: schedules.flatMap(({ reopened }) =>
          reopened.flatMap(({ checkId, fromMinistryMembershipId }) =>
            fromMinistryMembershipId
              ? [{ checkId, fromMinistryMembershipId }]
              : [],
          ),
        ),
      });
      if (notificationPending) {
        // What's open is resolved now, under the Schedule locks, not at delivery.
        const openChecks = schedules.flatMap(
          ({ cycleId, cycleName, created, reopened }) =>
            [...created, ...reopened].map(({ checkId }) => ({
              cycleId,
              cycleName,
              checkId,
            })),
        );
        const publishedSchedules =
          await this.availabilityOpener.listPublishedSchedules({
            churchId,
            ministryId: target.ministryId,
            tx,
          });
        await this.notifications.enqueue({
          tx,
          kind: 'ministry_added',
          to: [{ userId: target.subjectUserId, churchId }],
          data: {
            membershipId,
            ministryId: target.ministryId,
            actorId,
            ...(openChecks.length > 0 && { openChecks }),
            ...(publishedSchedules.length > 0 && { publishedSchedules }),
          },
          hold: undoWindow,
        });
      }
      const roles = await this.membershipRepository.listRoles({
        churchId,
        membershipId,
        tx,
      });
      return {
        kind: 'applied',
        memberId,
        membershipId,
        ministry: { id: target.ministryId, name: target.ministryName },
        ministryAccessLevel: accessLevel,
        roles,
        notificationPending,
        undoWindow,
      };
    });
  }

  undoAdd({
    churchId,
    actorId,
    ministryId,
    membershipId,
    undoKey,
  }: UndoMinistryAddRequest): Promise<UndoMinistryAddOutcome> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const target = await this.membershipRepository.lockUndoAddTarget({
        churchId,
        ministryId,
        membershipId,
        tx,
      });
      if (!target) return { kind: 'not-found' };
      // Undoing an add takes the authority to make it, read fresh under the lock.
      const decision =
        await this.authorityManager.decideManageMinistryMembership({
          churchId,
          userId: actorId,
          target: {
            ministryId,
            subjectUserId: target.subjectUserId,
            ministryAccessLevel: target.ministryAccessLevel,
            operation: 'add',
          },
          tx,
        });
      if (!decision.allowed) {
        return decision.reason === 'INSUFFICIENT_ACCESS_LEVEL'
          ? { kind: 'forbidden' }
          : { kind: 'not-found' };
      }
      const { undo } = target;
      // Another window's key, or an ended membership, has nothing to undo.
      if (
        !undo ||
        undo.window.undoKey !== undoKey ||
        target.status !== 'active'
      ) {
        throw new UndoWindowClosedError();
      }
      if (undo.actorId !== actorId) return { kind: 'forbidden' };
      const undoneAt = now();
      await this.guardUpcomingAssignments({
        churchId,
        target,
        scope: { kind: 'membership' },
        at: undoneAt,
        tx,
      });
      // Throws once the window ended or the Notification left: nothing is undone.
      await this.undoWindows.cancel({ tx, window: undo.window });
      await this.membershipRepository.removeUndoneAdd({
        churchId,
        actorId,
        target,
        correlationId: undoKey,
        changedAt: toDate({ instant: undoneAt }),
        tx,
      });
      return { kind: 'applied' };
    });
  }

  setMinistryRoles({
    churchId,
    actorId,
    memberId,
    membershipId,
    roleIds,
  }: SetMinistryRolesRequest): Promise<MinistryMembershipOutcome> {
    return this.unitOfWork.run(async (tx) => {
      const locked = await this.lockAndAuthorize({
        churchId,
        actorId,
        memberId,
        membershipId,
        operation: 'editRoles',
        tx,
      });
      if (locked.kind !== 'authorized') return locked;
      const { target } = locked;

      const requested = new Set(roleIds);
      const { addedRoleIds, removedRoleIds } = roleDifference({
        held: target.roleIds,
        requested,
      });
      const applied = {
        kind: 'applied',
        memberId,
        membershipId,
        ministryAccessLevel: target.ministryAccessLevel,
      } as const;
      if (addedRoleIds.length === 0 && removedRoleIds.length === 0) {
        const roles = await this.membershipRepository.listRoles({
          churchId,
          membershipId,
          tx,
        });
        return { ...applied, roles, changed: false };
      }

      await this.lockGrantableRoles({
        churchId,
        ministryId: target.ministryId,
        addedRoleIds,
        tx,
      });
      // A volunteer keeps an active Role (decision 6, #1599): added Roles are
      // active once locked as grantable; held ones count unless archived.
      if (target.ministryAccessLevel === 'volunteer') {
        const held = await this.membershipRepository.listRoles({
          churchId,
          membershipId,
          tx,
        });
        const keptActive = held.filter(
          (r) => !r.archived && requested.has(RoleId.from(r.id)),
        ).length;
        if (addedRoleIds.length + keptActive === 0) {
          throw new MinistryRoleRequiredError();
        }
      }
      const changedAt = now();
      await this.guardUpcomingAssignments({
        churchId,
        target,
        scope: { kind: 'roles', roleIds: removedRoleIds },
        at: changedAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const changedAtDate = toDate({ instant: changedAt });
      const roleChange = { churchId, target, addedRoleIds, removedRoleIds, tx };
      await this.membershipRepository.applyRoles(roleChange);
      const checks = await this.settleChecks({ churchId, target, tx });
      await this.membershipRepository.saveRoles({
        ...roleChange,
        actorId,
        correlationId,
        changedAt: changedAtDate,
        checks,
      });
      const roles = await this.membershipRepository.listRoles({
        churchId,
        membershipId,
        tx,
      });
      return { ...applied, roles, changed: true };
    });
  }

  async changeMinistryAccess({
    churchId,
    actorId,
    memberId,
    membershipId,
    accessLevel,
    roleIds,
  }: ChangeMinistryAccessRequest): Promise<MinistryMembershipOutcome> {
    return this.unitOfWork.run(async (tx) => {
      const locked = await this.lockAndAuthorize({
        churchId,
        actorId,
        memberId,
        membershipId,
        operation: 'changeLevel',
        tx,
      });
      if (locked.kind !== 'authorized') return locked;
      const { target } = locked;

      const held = await this.membershipRepository.listRoles({
        churchId,
        membershipId,
        tx,
      });
      // Omitted roleIds keep every held Role, archived ones included.
      const requested = new Set(roleIds ?? target.roleIds);
      const { addedRoleIds, removedRoleIds } = roleDifference({
        held: target.roleIds,
        requested,
      });
      const rolesChanged = addedRoleIds.length + removedRoleIds.length > 0;
      if (accessLevel === target.ministryAccessLevel && !rolesChanged) {
        return {
          kind: 'applied',
          memberId,
          membershipId,
          ministryAccessLevel: accessLevel,
          roles: held,
          changed: false,
        };
      }

      await this.lockGrantableRoles({
        churchId,
        ministryId: target.ministryId,
        addedRoleIds,
        tx,
      });
      // A demotion needs an active Role to land on; an unchanged volunteer keeps the plain "any Role" rule.
      const demoting =
        accessLevel === 'volunteer' && target.ministryAccessLevel === 'leader';
      const resulting = demoting
        ? addedRoleIds.length +
          held.filter((r) => !r.archived && requested.has(RoleId.from(r.id)))
            .length
        : requested.size;
      if (accessLevel === 'volunteer' && resulting === 0) {
        throw new MinistryRoleRequiredError();
      }
      const changedAt = now();
      await this.guardUpcomingAssignments({
        churchId,
        target,
        scope: { kind: 'roles', roleIds: removedRoleIds },
        at: changedAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const changedAtDate = toDate({ instant: changedAt });
      const roleChange = { churchId, target, addedRoleIds, removedRoleIds, tx };
      // Only a Role change moves eligibility; a level change alone leaves every check.
      let checks: MembershipCheckChanges = {
        withdrawnCheckIds: [],
        reopenedCheckIds: [],
      };
      if (rolesChanged) {
        await this.membershipRepository.applyRoles(roleChange);
        checks = await this.settleChecks({ churchId, target, tx });
      }
      await this.membershipRepository.saveAccess({
        ...roleChange,
        actorId,
        accessLevel,
        rolesChanged,
        correlationId,
        changedAt: changedAtDate,
        checks,
      });
      // Only a real level change by someone else is told; Roles alone tell no one.
      if (
        accessLevel !== target.ministryAccessLevel &&
        target.subjectUserId !== actorId
      ) {
        await this.notifications.enqueue({
          tx,
          kind: 'ministry_leader_level_changed',
          to: [{ userId: target.subjectUserId, churchId }],
          data: {
            membershipId,
            ministryId: target.ministryId,
            ministryAccessLevel: accessLevel,
          },
        });
      }
      const roles = await this.membershipRepository.listRoles({
        churchId,
        membershipId,
        tx,
      });
      return {
        kind: 'applied',
        memberId,
        membershipId,
        ministryAccessLevel: accessLevel,
        roles,
        changed: true,
      };
    });
  }

  endMinistryMembership({
    churchId,
    actorId,
    memberId,
    membershipId,
    message,
  }: EndMinistryMembershipRequest): Promise<EndMinistryMembershipOutcome> {
    return this.unitOfWork.run(async (tx) => {
      const locked = await this.lockAndAuthorize({
        churchId,
        actorId,
        memberId,
        membershipId,
        operation: 'endMembership',
        tx,
      });
      if (locked.kind !== 'authorized') return locked;
      const { target } = locked;
      const leftAt = now();
      await this.guardUpcomingAssignments({
        churchId,
        target,
        scope: { kind: 'membership' },
        at: leftAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const leftAtDate = toDate({ instant: leftAt });
      await this.membershipRepository.endMembership({
        churchId,
        actorId,
        target,
        correlationId,
        changedAt: leftAtDate,
        tx,
      });
      // Leaving on your own tells nobody; anyone else is told at once, with no undo.
      if (target.subjectUserId !== actorId) {
        await this.notifications.enqueue({
          tx,
          kind: 'ministry_removed',
          to: [{ userId: target.subjectUserId, churchId }],
          data: {
            membershipId,
            ministryId: target.ministryId,
            actorId,
            ...(message ? { message } : {}),
          },
        });
      }
      return {
        kind: 'applied',
        memberId,
        membershipId,
        status: 'inactive',
        leftAt,
        changed: true,
      };
    });
  }

  /**
   * Opens, reopens or withdraws the changed membership's checks to match its
   * Roles. An opened or reopened check is told to that person alone; one that
   * only grew or was withdrawn tells nobody.
   */
  private async settleChecks({
    churchId,
    target,
    tx,
  }: SettleMembershipChecksInput): Promise<MembershipCheckChanges> {
    const { schedules } = await this.availabilityOpener.open({
      churchId,
      ministryId: target.ministryId,
      ministryMembershipIds: [target.membershipId],
      path: 'settle',
      // Losing a Role reaches every unended Cycle, as leaving does.
      withdrawOnPublished: true,
      tx,
    });
    const checks: MembershipCheckChanges = {
      withdrawnCheckIds: [],
      reopenedCheckIds: [],
    };
    for (const { cycleId, created, reopened, withdrawn } of schedules) {
      checks.withdrawnCheckIds.push(...withdrawn.map(({ checkId }) => checkId));
      checks.reopenedCheckIds.push(...reopened.map(({ checkId }) => checkId));
      for (const { checkId } of [...created, ...reopened]) {
        await this.notifications.enqueue({
          tx,
          kind: 'availability_opened',
          to: [{ userId: target.subjectUserId, churchId }],
          data: { cycleId, ministryId: target.ministryId, checkId },
        });
      }
    }
    return checks;
  }

  /** Only active Roles of the target's Ministry are grantable; the share lock waits out a concurrent archive. */
  private async lockGrantableRoles({
    churchId,
    ministryId,
    addedRoleIds,
    tx,
  }: LockGrantableRolesInput): Promise<void> {
    const grantable = await this.roleRepository.lockActiveForUse({
      churchId,
      ministryId,
      roleIds: addedRoleIds,
      tx,
    });
    if (grantable.length !== addedRoleIds.length) {
      throw new InvalidMinistryRoleError();
    }
  }

  /**
   * Church lock, locked target chain, then the actor's authority read fresh
   * in the same transaction. An ended target is refused as inactive to an
   * admin and hidden from everyone else.
   */
  private async lockAndAuthorize({
    churchId,
    actorId,
    memberId,
    membershipId,
    operation,
    tx,
  }: LockAndAuthorizeInput): Promise<LockAndAuthorizeResult> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    if (operation === 'editRoles' || operation === 'changeLevel') {
      // The opener's Schedule locks come before the membership's (class comment).
      const ministryId = await this.membershipRepository.findMinistryId({
        churchId,
        membershipId,
        tx,
      });
      if (ministryId) {
        await this.availabilityOpener.lockMinistrySchedules({
          churchId,
          ministryId,
          tx,
        });
      }
    }
    const target = await this.membershipRepository.lockTarget({
      churchId,
      memberId,
      membershipId,
      tx,
    });
    if (!target) return { kind: 'not-found' };
    if (target.status !== 'active') {
      // Only an admin learns that the membership ended; to anyone else it is gone.
      const isAdmin = await this.authorityManager.canManageChurch({
        churchId,
        userId: actorId,
        tx,
      });
      if (!isAdmin) return { kind: 'not-found' };
      throw new MinistryMembershipInactiveError();
    }
    const decision = await this.authorityManager.decideManageMinistryMembership(
      {
        churchId,
        userId: actorId,
        target: {
          ministryId: target.ministryId,
          subjectUserId: target.subjectUserId,
          ministryAccessLevel: target.ministryAccessLevel,
          operation,
        },
        tx,
      },
    );
    if (decision.allowed) return { kind: 'authorized', target };
    // A refused target inside the actor's visible scope is 403; anything else hides it.
    return decision.reason === 'INSUFFICIENT_ACCESS_LEVEL'
      ? { kind: 'forbidden' }
      : { kind: 'not-found' };
  }

  /** The shared guard: no removed Role, or ended membership, may still be needed by an upcoming Assignment. */
  private async guardUpcomingAssignments({
    churchId,
    target,
    scope,
    at,
    tx,
  }: GuardUpcomingAssignmentsInput): Promise<void> {
    const assignments =
      await this.membershipRepository.listUpcomingMembershipAssignments({
        churchId,
        volunteerId: target.volunteerId,
        ministryId: target.ministryId,
        scope,
        at,
        tx,
      });
    if (assignments.length > 0) {
      throw new UpcomingAssignmentsError({ assignments });
    }
  }
}
