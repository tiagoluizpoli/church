import { NotFoundError } from '@lunalabs/building-blocks';
import { now, toDate } from '@lunalabs/time';
import { RoleId } from '../domain/branded-ids/role-id';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type {
  ApplyMembershipChangeInput,
  GuardMembershipChangeInput,
  IMinistryMembershipChange,
  LockMembershipChangeInput,
  MembershipChangeFacts,
  UndoMembershipStartInput,
} from '../domain/contracts/application/ministry-membership-change';
import type {
  AddToMinistryOutcome,
  AddToMinistryRequest,
  ApplyRolesChangeInput,
  ChangeMinistryAccessRequest,
  DbMinistryMembershipManagerDependencies,
  DropsOwnLeadershipInput,
  EndMinistryMembershipOutcome,
  EndMinistryMembershipRequest,
  IMinistryMembershipManager,
  LockAndAuthorizeInput,
  LockAndAuthorizeResult,
  LockGrantableRolesInput,
  MinistryMembershipOutcome,
  RoleDifferenceInput,
  SetMinistryRolesRequest,
  UndoMinistryAddOutcome,
  UndoMinistryAddRequest,
} from '../domain/contracts/application/ministry-membership-manager';
import type { IUndoWindows } from '../domain/contracts/application/undo-window';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  ChurchModuleRepository,
  ListChurchModulesInput,
} from '../domain/contracts/infrastructure/church-module.repository';
import type { MinistryMembershipRepository } from '../domain/contracts/infrastructure/ministry-membership.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import { AlreadyMinistryMemberError } from '../domain/errors/already-ministry-member';
import { InvalidMinistryRoleError } from '../domain/errors/invalid-ministry-role';
import { MinistryMembershipInactiveError } from '../domain/errors/ministry-membership-inactive';
import { MinistryRoleRequiredError } from '../domain/errors/ministry-role-required';
import { UndoWindowClosedError } from '../domain/errors/undo-window-closed';
import { VolunteersInAnotherChurchError } from '../domain/errors/volunteers-in-another-church';
import type { MembershipAuditFacts } from '../domain/membership-change-facts';
import { isModuleOn } from '../domain/module-state';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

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
 * An add, and a Roles or level change, ask each membership change answer
 * (Scheduling settles the Availability Checks), so they take its locks
 * first: Church → Ministry (SHARE) → every Schedule of the Ministry in a
 * Cycle not past (Cycle id order) → Volunteer profile → Ministry Membership
 * → Roles.
 * Ask and Publish take the Schedule lock before any membership lock, and an
 * Assignment its participation lock before its membership share lock, so
 * holding the Schedules first never waits on them in the other order.
 */
export class DbMinistryMembershipManager implements IMinistryMembershipManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly membershipRepository: MinistryMembershipRepository;
  private readonly roleRepository: RoleRepository;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly membershipChanges: IMinistryMembershipChange[];
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  private readonly undoWindows: IUndoWindows;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    authorityManager,
    churchAccessRepository,
    membershipRepository,
    roleRepository,
    churchModuleRepository,
    membershipChanges,
    notifications,
    undoWindows,
    unitOfWork,
  }: DbMinistryMembershipManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.membershipRepository = membershipRepository;
    this.roleRepository = roleRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.membershipChanges = membershipChanges;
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
      // The answers' Schedule locks come before the profile's (class comment).
      try {
        await this.lockChanges({ churchId, ministryId, tx });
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
      const addedAt = now();
      const facts = await this.applyChange({
        churchId,
        membership: {
          membershipId,
          ministryId: target.ministryId,
          subjectUserId: target.subjectUserId,
        },
        change: { kind: 'started' },
        at: addedAt,
        tx,
      });
      await this.membershipRepository.saveAdd({
        ...added,
        membershipId,
        // An undo's audit shares it, so the two rows read as one story.
        correlationId: undoWindow.undoKey,
        changedAt: toDate({ instant: addedAt }),
        // The undo facts: an undo hands them back to the answers.
        facts: facts.audit,
      });
      if (notificationPending) {
        await this.notifications.enqueue({
          tx,
          kind: 'ministry_added',
          to: [{ userId: target.subjectUserId, churchId }],
          data: {
            membershipId,
            ministryId: target.ministryId,
            actorId,
            ...facts.notice,
          },
          named: { actor: actorId },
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
      await this.guardChange({
        churchId,
        volunteerId: target.volunteerId,
        ministryId: target.ministryId,
        loss: { kind: 'membership' },
        at: undoneAt,
        tx,
      });
      // Throws once the window ended or the Notification left: nothing is undone.
      await this.undoWindows.cancel({ tx, window: undo.window });
      const added = await this.membershipRepository.findAddFacts({
        churchId,
        membershipId,
        correlationId: undoKey,
        tx,
      });
      const facts = await this.undoStart({
        churchId,
        membershipId,
        facts: added,
        at: undoneAt,
        tx,
      });
      await this.membershipRepository.removeUndoneAdd({
        churchId,
        actorId,
        target,
        correlationId: undoKey,
        changedAt: toDate({ instant: undoneAt }),
        facts,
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
      await this.guardChange({
        churchId,
        volunteerId: target.volunteerId,
        ministryId: target.ministryId,
        loss: { kind: 'roles', roleIds: removedRoleIds },
        at: changedAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const changedAtDate = toDate({ instant: changedAt });
      const roleChange = { churchId, target, addedRoleIds, removedRoleIds, tx };
      await this.membershipRepository.applyRoles(roleChange);
      const { audit } = await this.applyRolesChange({
        churchId,
        target,
        at: changedAt,
        tx,
      });
      await this.membershipRepository.saveRoles({
        ...roleChange,
        actorId,
        correlationId,
        changedAt: changedAtDate,
        facts: audit,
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
        accessLevel,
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
      await this.guardChange({
        churchId,
        volunteerId: target.volunteerId,
        ministryId: target.ministryId,
        loss: { kind: 'roles', roleIds: removedRoleIds },
        at: changedAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const changedAtDate = toDate({ instant: changedAt });
      const roleChange = { churchId, target, addedRoleIds, removedRoleIds, tx };
      // Only a Role change moves eligibility; a level change alone leaves every check.
      let facts: MembershipAuditFacts = {};
      if (rolesChanged) {
        await this.membershipRepository.applyRoles(roleChange);
        ({ audit: facts } = await this.applyRolesChange({
          churchId,
          target,
          at: changedAt,
          tx,
        }));
      }
      await this.membershipRepository.saveAccess({
        ...roleChange,
        actorId,
        accessLevel,
        rolesChanged,
        correlationId,
        changedAt: changedAtDate,
        facts,
      });
      // Only a real level change by someone else is told; Roles alone tell no one.
      if (
        accessLevel !== target.ministryAccessLevel &&
        target.subjectUserId !== actorId
      ) {
        const peopleOnly =
          accessLevel === 'leader' &&
          (await this.leadsPeopleOnly({ churchId, tx }));
        await this.notifications.enqueue({
          tx,
          kind: 'ministry_leader_level_changed',
          to: [{ userId: target.subjectUserId, churchId }],
          data: {
            membershipId,
            ministryId: target.ministryId,
            ministryAccessLevel: accessLevel,
            ...(peopleOnly && { peopleOnly }),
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
      await this.guardChange({
        churchId,
        volunteerId: target.volunteerId,
        ministryId: target.ministryId,
        loss: { kind: 'membership' },
        at: leftAt,
        tx,
      });

      const correlationId = crypto.randomUUID();
      const ended = {
        churchId,
        target,
        changedAt: toDate({ instant: leftAt }),
        tx,
      };
      await this.membershipRepository.endMembership(ended);
      const { audit } = await this.applyChange({
        churchId,
        membership: target,
        change: { kind: 'ended', reason: 'left' },
        at: leftAt,
        tx,
      });
      await this.membershipRepository.saveEnd({
        ...ended,
        actorId,
        correlationId,
        facts: audit,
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
          named: { actor: actorId },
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

  /** The changed Roles, already saved, through every answer. */
  private applyRolesChange({
    churchId,
    target,
    at,
    tx,
  }: ApplyRolesChangeInput): Promise<MembershipChangeFacts> {
    return this.applyChange({
      churchId,
      membership: target,
      change: { kind: 'rolesChanged' },
      at,
      tx,
    });
  }

  private async lockChanges(input: LockMembershipChangeInput): Promise<void> {
    for (const answer of this.membershipChanges) await answer.lock(input);
  }

  /** The first answer's refusal stops the change. */
  private async guardChange(input: GuardMembershipChangeInput): Promise<void> {
    for (const answer of this.membershipChanges) {
      const refusal = await answer.guard(input);
      if (refusal) throw refusal;
    }
  }

  /** Every answer's facts, merged unread; the notice, only of the Modules on now. */
  private async applyChange(
    input: ApplyMembershipChangeInput,
  ): Promise<MembershipChangeFacts> {
    const { churchId, tx } = input;
    const modulesOn = await this.churchModuleRepository.listOn({
      churchId,
      tx,
    });
    let facts: MembershipChangeFacts = { audit: {}, notice: {} };
    for (const answer of this.membershipChanges) {
      const { audit, notice } = await answer.apply(input);
      const isOn = isModuleOn({ module: answer.module, modulesOn });
      facts = {
        audit: { ...facts.audit, ...audit },
        notice: isOn ? { ...facts.notice, ...notice } : facts.notice,
      };
    }
    return facts;
  }

  /** No Module on now has work for a leader, so only the people are theirs. */
  private async leadsPeopleOnly(
    input: ListChurchModulesInput,
  ): Promise<boolean> {
    const modulesOn = await this.churchModuleRepository.listOn(input);
    return !this.membershipChanges.some(({ module }) =>
      isModuleOn({ module, modulesOn }),
    );
  }

  private async undoStart(
    input: UndoMembershipStartInput,
  ): Promise<MembershipAuditFacts> {
    let facts: MembershipAuditFacts = {};
    for (const answer of this.membershipChanges) {
      facts = { ...facts, ...(await answer.undo(input)) };
    }
    return facts;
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

  /** Whether the actor may drop their own leadership of the target's Ministry. */
  private async dropsOwnLeadership({
    churchId,
    actorId,
    target: { ministryId },
    tx,
  }: DropsOwnLeadershipInput): Promise<boolean> {
    const { allowed } = await this.authorityManager.decidePermission({
      churchId,
      userId: actorId,
      question: {
        permission: 'core:own-access-roles.change',
        record: {
          churchId,
          ministryId,
          accessRole: 'ministry-leader',
          isSelf: true,
        },
      },
      tx,
    });
    return allowed;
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
    accessLevel,
    tx,
  }: LockAndAuthorizeInput): Promise<LockAndAuthorizeResult> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    if (operation === 'editRoles' || operation === 'changeLevel') {
      // The answers' Schedule locks come before the membership's (class comment).
      const ministryId = await this.membershipRepository.findMinistryId({
        churchId,
        membershipId,
        tx,
      });
      if (ministryId) await this.lockChanges({ churchId, ministryId, tx });
    }
    const target = await this.membershipRepository.lockTarget({
      churchId,
      memberId,
      membershipId,
      tx,
    });
    if (!target) return { kind: 'not-found' };
    if (target.status !== 'active') {
      // An ended membership puts the person in no Ministry as far as this one
      // goes: only who sees the whole Church learns of it; to a leader it is gone.
      const { allowed } = await this.authorityManager.decidePermission({
        churchId,
        userId: actorId,
        question: {
          permission: 'core:people.view',
          record: { churchId, ministryId: null },
        },
        tx,
      });
      if (!allowed) return { kind: 'not-found' };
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
    // A leader lowering themselves to Volunteer drops their own leadership.
    const lowersOwnLevel =
      operation === 'changeLevel' &&
      accessLevel === 'volunteer' &&
      target.subjectUserId === actorId;
    if (
      lowersOwnLevel &&
      target.ministryAccessLevel === 'leader' &&
      (await this.dropsOwnLeadership({ churchId, actorId, target, tx }))
    ) {
      return { kind: 'authorized', target };
    }
    // A refused target inside the actor's visible scope is 403, as is a level
    // change of their own membership, which only a drop gets this far with;
    // anything else hides it.
    return decision.reason === 'INSUFFICIENT_ACCESS_LEVEL' || lowersOwnLevel
      ? { kind: 'forbidden' }
      : { kind: 'not-found' };
  }
}
