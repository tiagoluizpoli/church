import {
  assignment,
  availabilityCheck,
  member as churchMember,
  cycle,
  event,
  identityAudit,
  type MinistryMembershipAddedDetails,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  role,
  sector,
  shift,
  shiftRequirement,
  volunteer,
} from '@church/db';
import { fromDate, toDate } from '@church/time';
import { and, asc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
  MinistryId,
  RoleId,
  UndoKey,
  UserId,
  VolunteerId,
} from '../../domain/branded-ids';
import type {
  AddMembershipInput,
  AddTarget,
  ApplyMembershipRolesInput,
  EndMembershipInput,
  FindMembershipMinistryInput,
  FindMembershipStandingInput,
  ListMembershipRolesInput,
  ListUpcomingMembershipAssignmentsInput,
  LockAddTargetInput,
  LockMembershipTargetInput,
  LockUndoAddTargetInput,
  MembershipStanding,
  MembershipTarget,
  MinistryMembershipRepository,
  RemoveUndoneAddInput,
  SaveAddInput,
  SaveMembershipAccessInput,
  SaveMembershipRolesInput,
  UndoAddTarget,
} from '../../domain/contracts/infrastructure/ministry-membership.repository';
import { ACTIVE_ASSIGNMENT_STATUSES } from '../../domain/entities/assignment';
import type { PersonDetailRole } from '../../domain/entities/people-list-item';
import { VolunteersInAnotherChurchError } from '../../domain/errors/volunteers-in-another-church';
import type { UpcomingMembershipAssignment } from '../../domain/upcoming-membership-assignments';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  DrizzleMinistryMembershipRepositoryInput,
  HoldsAnyMembershipInput,
  InsertAddedVolunteerInput,
  RestoreReopenedChecksInput,
} from './drizzle-ministry-membership.repository.types';
import { getClient, isValidUuid, withChurchIsolation } from './helpers';
import {
  grantMinistryMembershipRoles,
  insertMinistryMembership,
} from './ministry-grant';
import { isUniqueViolation } from './unique-violation';

/** The one-active-Volunteer-profile partial unique index: the backstop of a cross-Church race. */
const ONE_ACTIVE_PROFILE = 'volunteer_user_id_active_idx';

/** The ids every Ministry Membership audit starts with. */
function membershipFacts({ target }: Pick<SaveMembershipRolesInput, 'target'>) {
  return {
    churchMembershipId: target.memberId,
    ministryMembershipId: target.membershipId,
    ministryId: target.ministryId,
  };
}

/** The complete Role set before and after, ids sorted. */
function roleFacts({
  target,
  addedRoleIds,
  removedRoleIds,
}: SaveMembershipRolesInput) {
  const removed = new Set(removedRoleIds);
  return {
    beforeRoleIds: [...target.roleIds].sort(),
    afterRoleIds: [
      ...target.roleIds.filter((id) => !removed.has(id)),
      ...addedRoleIds,
    ].sort(),
  };
}

/** The checks a Role change withdrew and reopened, ids sorted. */
function checkFacts({ checks }: Pick<SaveMembershipRolesInput, 'checks'>) {
  return {
    withdrawnAvailabilityCheckIds: [...checks.withdrawnCheckIds].sort(),
    reopenedAvailabilityCheckIds: [...checks.reopenedCheckIds].sort(),
  };
}

export class DrizzleMinistryMembershipRepository
  implements MinistryMembershipRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMinistryMembershipRepositoryInput) {
    this.db = db;
  }

  async lockTarget({
    churchId,
    memberId,
    membershipId,
    tx,
  }: LockMembershipTargetInput): Promise<MembershipTarget | undefined> {
    if (!isValidUuid(membershipId)) return undefined;
    const db = getClient({ db: this.db, tx });
    // list-order: one member by primary key
    const [subject] = await db
      .select({ userId: churchMember.userId })
      .from(churchMember)
      .where(
        and(
          eq(churchMember.id, memberId),
          eq(churchMember.organizationId, churchId),
        ),
      );
    if (!subject) return undefined;
    // NO KEY UPDATE conflicts with Volunteer Transfer's and Assignment
    // qualification reads' locks, never with the KEY SHARE of FK inserts.
    // list-order: locks the one live volunteer profile per user and church
    const [profile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, subject.userId),
          withChurchIsolation({ table: volunteer, churchId }),
          isNull(volunteer.leftAt),
        ),
      )
      .for('no key update');
    if (!profile) return undefined;
    // list-order: locks one membership by primary key
    const [membership] = await db
      .select({
        ministryId: ministryMembership.ministryId,
        ministryAccessLevel: ministryMembership.ministryAccessLevel,
        status: ministryMembership.status,
      })
      .from(ministryMembership)
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(ministryMembership.id, membershipId),
          eq(ministryMembership.volunteerId, profile.id),
          withChurchIsolation({ table: ministryMembership, churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .for('no key update', { of: ministryMembership });
    if (!membership) return undefined;
    // list-order: role ids, diffed as Sets and sorted in the audit
    const roleRows = await db
      .select({ roleId: ministryMembershipRole.roleId })
      .from(ministryMembershipRole)
      .where(
        and(
          eq(ministryMembershipRole.ministryMembershipId, membershipId),
          withChurchIsolation({ table: ministryMembershipRole, churchId }),
        ),
      );
    return {
      memberId,
      membershipId,
      subjectUserId: UserId.from(subject.userId),
      volunteerId: VolunteerId.from(profile.id),
      ministryId: MinistryId.from(membership.ministryId),
      ministryAccessLevel: membership.ministryAccessLevel,
      status: membership.status,
      roleIds: roleRows.map((row) => RoleId.from(row.roleId)),
    };
  }

  async listUpcomingMembershipAssignments({
    churchId,
    volunteerId,
    ministryId,
    scope,
    at,
    tx,
  }: ListUpcomingMembershipAssignmentsInput): Promise<
    UpcomingMembershipAssignment[]
  > {
    if (scope.kind === 'roles' && scope.roleIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .selectDistinctOn([shift.startTime, assignment.id], {
        assignmentId: assignment.id,
        eventId: event.id,
        eventTitle: event.title,
        eventTimeBlockId: shift.eventTimeBlockId,
        shiftId: shift.id,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
        roleId: role.id,
        roleName: role.name,
        sectorId: sector.id,
        sectorName: sector.name,
        ministryId: ministryParticipation.ministryId,
        cycleId: event.cycleId,
      })
      .from(assignment)
      .innerJoin(
        shiftRequirement,
        eq(shiftRequirement.id, assignment.shiftRequirementId),
      )
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(shift, eq(shift.id, assignment.shiftId))
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(
        and(
          withChurchIsolation({ table: assignment, churchId }),
          eq(assignment.volunteerId, volunteerId),
          eq(ministryParticipation.ministryId, ministryId),
          inArray(assignment.status, ACTIVE_ASSIGNMENT_STATUSES),
          ne(event.status, 'cancelled'),
          // The Event end, not the Shift's: a running Event protects its ended Shifts.
          gt(event.end, toDate({ instant: at })),
          scope.kind === 'roles'
            ? inArray(shiftRequirement.roleId, scope.roleIds)
            : undefined,
        ),
      )
      .orderBy(asc(shift.startTime), asc(assignment.id));
    return rows.map((row) => ({
      ...row,
      shiftStart: fromDate({ date: row.shiftStart }),
      shiftEnd: fromDate({ date: row.shiftEnd }),
    }));
  }

  async findMinistryId({
    churchId,
    membershipId,
    tx,
  }: FindMembershipMinistryInput): Promise<MinistryId | undefined> {
    if (!isValidUuid(membershipId)) return undefined;
    // list-order: one membership by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({ ministryId: ministryMembership.ministryId })
      .from(ministryMembership)
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(ministryMembership.id, membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
          isNull(ministry.deletedAt),
        ),
      );
    return row ? MinistryId.from(row.ministryId) : undefined;
  }

  async saveRoles(input: SaveMembershipRolesInput): Promise<void> {
    const { churchId, actorId, target, correlationId, changedAt, tx } = input;
    await getClient({ db: this.db, tx })
      .insert(identityAudit)
      .values({
        churchId,
        actorId,
        subjectId: target.subjectUserId,
        action: 'ministry_roles_changed',
        details: {
          ...membershipFacts(input),
          ...roleFacts(input),
          ...checkFacts(input),
        },
        correlationId,
        timestamp: changedAt,
      });
  }

  async saveAccess(input: SaveMembershipAccessInput): Promise<void> {
    const {
      churchId,
      actorId,
      target,
      accessLevel,
      rolesChanged,
      correlationId,
      changedAt,
      tx,
    } = input;
    const db = getClient({ db: this.db, tx });
    await db
      .update(ministryMembership)
      .set({ ministryAccessLevel: accessLevel })
      .where(
        and(
          eq(ministryMembership.id, target.membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.subjectUserId,
      action: 'ministry_access_changed',
      details: {
        ...membershipFacts(input),
        beforeAccessLevel: target.ministryAccessLevel,
        afterAccessLevel: accessLevel,
        ...(rolesChanged ? { ...roleFacts(input), ...checkFacts(input) } : {}),
      },
      correlationId,
      timestamp: changedAt,
    });
  }

  async applyRoles({
    churchId,
    target,
    addedRoleIds,
    removedRoleIds,
    tx,
  }: ApplyMembershipRolesInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    if (removedRoleIds.length > 0) {
      await db
        .delete(ministryMembershipRole)
        .where(
          and(
            eq(
              ministryMembershipRole.ministryMembershipId,
              target.membershipId,
            ),
            inArray(ministryMembershipRole.roleId, removedRoleIds),
            withChurchIsolation({ table: ministryMembershipRole, churchId }),
          ),
        );
    }
    if (addedRoleIds.length > 0) {
      await db.insert(ministryMembershipRole).values(
        addedRoleIds.map((roleId) => ({
          churchId,
          ministryMembershipId: target.membershipId,
          roleId,
        })),
      );
    }
  }

  async endMembership({
    churchId,
    actorId,
    target,
    correlationId,
    changedAt,
    tx,
  }: EndMembershipInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: changedAt })
      .where(
        and(
          eq(ministryMembership.id, target.membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    // A confirmed check is withdrawn too: its answers could still be edited.
    const withdrawn = await db
      .update(availabilityCheck)
      .set({ withdrawnAt: changedAt })
      .where(
        and(
          eq(availabilityCheck.ministryMembershipId, target.membershipId),
          withChurchIsolation({ table: availabilityCheck, churchId }),
          isNull(availabilityCheck.withdrawnAt),
          inArray(
            availabilityCheck.cycleId,
            db
              .select({ id: cycle.id })
              .from(cycle)
              .where(
                and(
                  withChurchIsolation({ table: cycle, churchId }),
                  ne(cycle.state, 'past'),
                ),
              ),
          ),
        ),
      )
      .returning({ id: availabilityCheck.id });
    const withdrawnCheckIds = withdrawn.map((row) => row.id).sort();
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.subjectUserId,
      action: 'ministry_membership_ended',
      details: {
        ...membershipFacts({ target }),
        retainedRoleIds: [...target.roleIds].sort(),
        withdrawnAvailabilityCheckIds: withdrawnCheckIds,
        beforeStatus: 'active',
        afterStatus: 'inactive',
      },
      correlationId,
      timestamp: changedAt,
    });
  }

  async lockAddTarget({
    churchId,
    memberId,
    ministryId,
    tx,
  }: LockAddTargetInput): Promise<AddTarget | undefined> {
    if (!isValidUuid(ministryId)) return undefined;
    const db = getClient({ db: this.db, tx });
    // list-order: one member by primary key
    const [subject] = await db
      .select({ userId: churchMember.userId })
      .from(churchMember)
      .where(
        and(
          eq(churchMember.id, memberId),
          eq(churchMember.organizationId, churchId),
        ),
      );
    if (!subject) return undefined;
    // The Volunteer Transfer order: the profile before the Ministry.
    // list-order: locks the one live volunteer profile per user and church
    const [profile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, subject.userId),
          withChurchIsolation({ table: volunteer, churchId }),
          isNull(volunteer.leftAt),
        ),
      )
      .for('no key update');
    // SHARE: an archive of the Ministry waits for this add to commit.
    // list-order: locks one ministry by primary key
    const [live] = await db
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .for('share');
    if (!live) return undefined;
    const [elsewhere] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, subject.userId),
          ne(volunteer.churchId, churchId),
          isNull(volunteer.leftAt),
        ),
      )
      .limit(1);
    const [membership] = profile
      ? await db
          .select({ id: ministryMembership.id })
          .from(ministryMembership)
          .where(
            and(
              eq(ministryMembership.volunteerId, profile.id),
              eq(ministryMembership.ministryId, ministryId),
              eq(ministryMembership.status, 'active'),
              isNull(ministryMembership.leftAt),
            ),
          )
          .limit(1)
      : [];
    return {
      memberId,
      subjectUserId: UserId.from(subject.userId),
      ...(profile && { volunteerId: VolunteerId.from(profile.id) }),
      ministryId: MinistryId.from(live.id),
      ministryName: live.name,
      volunteersInAnotherChurch: !!elsewhere,
      alreadyMember: !!membership,
    };
  }

  async addMembership({
    churchId,
    actorId,
    target,
    accessLevel,
    roleIds,
    undo,
    tx,
  }: AddMembershipInput): Promise<string> {
    const db = getClient({ db: this.db, tx });
    const volunteerId =
      target.volunteerId ??
      (await this.insertVolunteer({
        db,
        churchId,
        userId: target.subjectUserId,
      }));
    const membershipId = await insertMinistryMembership({
      db,
      churchId,
      ministryId: target.ministryId,
      volunteerId,
      ministryAccessLevel: accessLevel,
      ...(undo && {
        undo: {
          undoKey: undo.undoKey,
          undoEndsAt: toDate({ instant: undo.endsAt }),
          undoActorId: actorId,
          undoRemovesVolunteer: !target.volunteerId,
        },
      }),
    });
    await grantMinistryMembershipRoles({
      db,
      churchId,
      ministryMembershipId: membershipId,
      roleIds,
    });
    return membershipId;
  }

  async saveAdd({
    churchId,
    actorId,
    target,
    membershipId,
    accessLevel,
    roleIds,
    correlationId,
    changedAt,
    reopenedChecks,
    tx,
  }: SaveAddInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(identityAudit)
      .values({
        churchId,
        actorId,
        subjectId: target.subjectUserId,
        action: 'ministry_membership_added',
        details: {
          churchMembershipId: target.memberId,
          ministryMembershipId: membershipId,
          ministryId: target.ministryId,
          accessLevel,
          roleIds: [...roleIds].sort(),
          createdVolunteerProfile: !target.volunteerId,
          reopenedAvailabilityChecks: reopenedChecks
            .map(({ checkId, fromMinistryMembershipId }) => ({
              checkId,
              fromMinistryMembershipId,
            }))
            .sort((a, b) => a.checkId.localeCompare(b.checkId)),
        },
        correlationId,
        timestamp: changedAt,
      });
  }

  async lockUndoAddTarget({
    churchId,
    ministryId,
    membershipId,
    tx,
  }: LockUndoAddTargetInput): Promise<UndoAddTarget | undefined> {
    if (!isValidUuid(membershipId) || !isValidUuid(ministryId)) {
      return undefined;
    }
    const db = getClient({ db: this.db, tx });
    // list-order: one membership by primary key
    const [found] = await db
      .select({ volunteerId: ministryMembership.volunteerId })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.id, membershipId),
          eq(ministryMembership.ministryId, ministryId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    if (!found) return undefined;
    // The Volunteer Transfer order: the profile before the membership. FOR
    // UPDATE, since the undo may delete both.
    // list-order: locks one volunteer profile by primary key
    const [profile] = await db
      .select({ id: volunteer.id, userId: volunteer.userId })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.id, found.volunteerId),
          withChurchIsolation({ table: volunteer, churchId }),
        ),
      )
      .for('update');
    if (!profile) return undefined;
    // list-order: locks one membership by primary key
    const [membership] = await db
      .select({
        ministryAccessLevel: ministryMembership.ministryAccessLevel,
        status: ministryMembership.status,
        volunteerId: ministryMembership.volunteerId,
        undoKey: ministryMembership.undoKey,
        undoEndsAt: ministryMembership.undoEndsAt,
        undoActorId: ministryMembership.undoActorId,
        undoRemovesVolunteer: ministryMembership.undoRemovesVolunteer,
      })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.id, membershipId),
          eq(ministryMembership.ministryId, ministryId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      )
      .for('update');
    // Gone, or moved to another profile, while this waited.
    if (!membership || membership.volunteerId !== profile.id) return undefined;
    // list-order: one member per user and church (unique)
    const [subject] = await db
      .select({ id: churchMember.id })
      .from(churchMember)
      .where(
        and(
          eq(churchMember.userId, profile.userId),
          eq(churchMember.organizationId, churchId),
        ),
      );
    if (!subject) return undefined;
    // list-order: role ids, recorded as a Set
    const roleRows = await db
      .select({ roleId: ministryMembershipRole.roleId })
      .from(ministryMembershipRole)
      .where(
        and(
          eq(ministryMembershipRole.ministryMembershipId, membershipId),
          withChurchIsolation({ table: ministryMembershipRole, churchId }),
        ),
      );
    const { undoKey, undoEndsAt, undoActorId } = membership;
    return {
      memberId: subject.id,
      membershipId,
      subjectUserId: UserId.from(profile.userId),
      volunteerId: VolunteerId.from(profile.id),
      ministryId: MinistryId.from(ministryId),
      ministryAccessLevel: membership.ministryAccessLevel,
      status: membership.status,
      roleIds: roleRows.map((row) => RoleId.from(row.roleId)),
      ...(undoKey &&
        undoEndsAt &&
        undoActorId && {
          undo: {
            window: {
              undoKey: UndoKey.from(undoKey),
              endsAt: fromDate({ date: undoEndsAt }),
            },
            actorId: UserId.from(undoActorId),
            removesVolunteer: membership.undoRemovesVolunteer === true,
          },
        }),
    };
  }

  async removeUndoneAdd({
    churchId,
    actorId,
    target,
    correlationId,
    changedAt,
    tx,
  }: RemoveUndoneAddInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    // A rejoin's earlier checks go back where they were; the rest cascade.
    const restored = await this.restoreReopenedChecks({
      db,
      churchId,
      target,
      correlationId,
      changedAt,
    });
    // Its Roles, Teams and remaining Availability Checks cascade with it.
    await db
      .delete(ministryMembership)
      .where(
        and(
          eq(ministryMembership.id, target.membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    // A later add may have placed the same new profile in another Ministry.
    const removeVolunteer =
      target.undo?.removesVolunteer === true &&
      !(await this.holdsAnyMembership({ db, volunteerId: target.volunteerId }));
    if (removeVolunteer) {
      await db
        .delete(volunteer)
        .where(
          and(
            eq(volunteer.id, target.volunteerId),
            withChurchIsolation({ table: volunteer, churchId }),
          ),
        );
    }
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.subjectUserId,
      action: 'ministry_membership_add_undone',
      details: {
        ...membershipFacts({ target }),
        removedVolunteerProfile: removeVolunteer,
        restoredAvailabilityCheckIds: restored,
      },
      correlationId,
      timestamp: changedAt,
    });
  }

  /** Moves each check the add's audit says it reopened back, withdrawn; returns their ids, sorted. */
  private async restoreReopenedChecks({
    db,
    churchId,
    target,
    correlationId,
    changedAt,
  }: RestoreReopenedChecksInput): Promise<string[]> {
    // list-order: the add's one audit row, by its correlation id and membership
    const [added] = await db
      .select({ details: identityAudit.details })
      .from(identityAudit)
      .where(
        and(
          withChurchIsolation({ table: identityAudit, churchId }),
          eq(identityAudit.correlationId, correlationId),
          eq(identityAudit.action, 'ministry_membership_added'),
          sql`${identityAudit.details}->>'ministryMembershipId' = ${target.membershipId}`,
        ),
      )
      .limit(1);
    const details = added?.details as MinistryMembershipAddedDetails | null;
    const restored: string[] = [];
    for (const moved of details?.reopenedAvailabilityChecks ?? []) {
      const [row] = await db
        .update(availabilityCheck)
        .set({
          ministryMembershipId: moved.fromMinistryMembershipId,
          withdrawnAt: changedAt,
        })
        .where(
          and(
            withChurchIsolation({ table: availabilityCheck, churchId }),
            eq(availabilityCheck.id, moved.checkId),
            eq(availabilityCheck.ministryMembershipId, target.membershipId),
          ),
        )
        .returning({ id: availabilityCheck.id });
      if (row) restored.push(row.id);
    }
    return restored.sort();
  }

  private async holdsAnyMembership({
    db,
    volunteerId,
  }: HoldsAnyMembershipInput): Promise<boolean> {
    // list-order: an existence check
    const [held] = await db
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .where(eq(ministryMembership.volunteerId, volunteerId))
      .limit(1);
    return Boolean(held);
  }

  /** A fresh profile, the way redemption creates one; the partial unique index refuses a second active one. */
  private async insertVolunteer({
    db,
    churchId,
    userId,
  }: InsertAddedVolunteerInput): Promise<string> {
    try {
      const [created] = await db
        .insert(volunteer)
        .values({ churchId, userId })
        .returning({ id: volunteer.id });
      if (!created) throw new Error('Volunteer insert failed');
      return created.id;
    } catch (error) {
      if (isUniqueViolation({ error, constraint: ONE_ACTIVE_PROFILE })) {
        throw new VolunteersInAnotherChurchError();
      }
      throw error;
    }
  }

  async listRoles({
    churchId,
    membershipId,
    tx,
  }: ListMembershipRolesInput): Promise<PersonDetailRole[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ id: role.id, name: role.name, archivedAt: role.archivedAt })
      .from(ministryMembershipRole)
      .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
      .where(
        and(
          eq(ministryMembershipRole.ministryMembershipId, membershipId),
          withChurchIsolation({ table: ministryMembershipRole, churchId }),
        ),
      )
      .orderBy(asc(role.name), asc(role.id));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      archived: !!row.archivedAt,
    }));
  }

  async findStanding({
    churchId,
    membershipId,
  }: FindMembershipStandingInput): Promise<MembershipStanding | undefined> {
    if (!isValidUuid(membershipId)) return undefined;
    // list-order: one membership by primary key
    const [found] = await this.db
      .select({ ministryAccessLevel: ministryMembership.ministryAccessLevel })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.id, membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    if (!found) return undefined;
    const roles = await this.db
      .select({ name: role.name })
      .from(ministryMembershipRole)
      .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
      .where(
        and(
          eq(ministryMembershipRole.ministryMembershipId, membershipId),
          withChurchIsolation({ table: ministryMembershipRole, churchId }),
        ),
      )
      .orderBy(asc(role.name), asc(role.id));
    return {
      ministryAccessLevel: found.ministryAccessLevel,
      roleNames: roles.map(({ name }) => name),
    };
  }
}
