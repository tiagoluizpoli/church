import {
  member as churchMember,
  type IdentityAuditDetails,
  identityAudit,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  revokeMinistryLeader,
  role,
  volunteer,
} from '@church/db';
import { fromDate, toDate } from '@lunalabs/time';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { MinistryId } from '../../domain/branded-ids/ministry-id';
import { RoleId } from '../../domain/branded-ids/role-id';
import { UndoKey } from '../../domain/branded-ids/undo-key';
import { UserId } from '../../domain/branded-ids/user-id';
import { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type {
  AddMembershipInput,
  AddTarget,
  ApplyMembershipRolesInput,
  EndMembershipInput,
  FindAddFactsInput,
  FindMembershipMinistryInput,
  FindMembershipStandingInput,
  ListMembershipRolesInput,
  LockAddTargetInput,
  LockMembershipTargetInput,
  LockUndoAddTargetInput,
  MembershipStanding,
  MembershipTarget,
  MinistryMembershipRepository,
  RemoveUndoneAddInput,
  SaveAddInput,
  SaveEndInput,
  SaveMembershipAccessInput,
  SaveMembershipRolesInput,
  UndoAddTarget,
} from '../../domain/contracts/infrastructure/ministry-membership.repository';
import type { PersonDetailRole } from '../../domain/entities/people-list-item';
import { VolunteersInAnotherChurchError } from '../../domain/errors/volunteers-in-another-church';
import type { MembershipAuditFacts } from '../../domain/membership-change-facts';
import {
  isMinistryLeaderForInformationOnly,
  leadsMinistry,
} from './access-conditions';
import type {
  DeleteFreshVolunteerInput,
  DrizzleMinistryMembershipRepositoryInput,
  HoldsAnyMembershipInput,
  InsertAddedVolunteerInput,
} from './drizzle-ministry-membership.repository.types';
import { getClient, isValidUuid, withChurchIsolation } from './helpers';
import {
  grantMinistryMembershipRoles,
  insertMinistryMembership,
  saveMinistryLevel,
} from './ministry-grant';
import { isRestrictViolation, isUniqueViolation } from './unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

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
    // The level must be read by a statement after the lock, never by the locking one, to see what it waited for.
    // list-order: role ids, diffed as Sets and sorted in the audit
    const standing = await db
      .select({
        leads: leadsMinistry({
          userId: subject.userId,
          churchId,
          ministryId: ministryMembership.ministryId,
        }),
        roleId: ministryMembershipRole.roleId,
      })
      .from(ministryMembership)
      .leftJoin(
        ministryMembershipRole,
        and(
          eq(
            ministryMembershipRole.ministryMembershipId,
            ministryMembership.id,
          ),
          withChurchIsolation({ table: ministryMembershipRole, churchId }),
        ),
      )
      .where(eq(ministryMembership.id, membershipId));
    return {
      memberId,
      membershipId,
      subjectUserId: UserId.from(subject.userId),
      volunteerId: VolunteerId.from(profile.id),
      ministryId: MinistryId.from(membership.ministryId),
      ministryAccessLevel: standing.some(({ leads }) => leads)
        ? 'leader'
        : 'volunteer',
      status: membership.status,
      roleIds: standing.flatMap(({ roleId }) =>
        roleId ? [RoleId.from(roleId)] : [],
      ),
    };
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
          ...input.facts,
          ...membershipFacts(input),
          ...roleFacts(input),
        } as IdentityAuditDetails,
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
    await saveMinistryLevel({
      db,
      churchId,
      ministryId: target.ministryId,
      userId: target.subjectUserId,
      ministryAccessLevel: accessLevel,
    });
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.subjectUserId,
      action: 'ministry_access_changed',
      details: {
        ...(rolesChanged ? input.facts : {}),
        ...membershipFacts(input),
        beforeAccessLevel: target.ministryAccessLevel,
        afterAccessLevel: accessLevel,
        ...(rolesChanged ? roleFacts(input) : {}),
      } as IdentityAuditDetails,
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
    target,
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
    await revokeMinistryLeader({
      db,
      churchId,
      ministryIds: [target.ministryId],
      userId: target.subjectUserId,
    });
  }

  async saveEnd({
    churchId,
    actorId,
    target,
    correlationId,
    changedAt,
    facts,
    tx,
  }: SaveEndInput): Promise<void> {
    const details: MembershipAuditFacts = {
      ...facts,
      ...membershipFacts({ target }),
      retainedRoleIds: [...target.roleIds].sort(),
      beforeStatus: 'active',
      afterStatus: 'inactive',
    };
    await getClient({ db: this.db, tx })
      .insert(identityAudit)
      .values({
        churchId,
        actorId,
        subjectId: target.subjectUserId,
        action: 'ministry_membership_ended',
        // The answers' facts are kept unread, so the row's shape is known only at runtime.
        details: details as unknown as IdentityAuditDetails,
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
      userId: target.subjectUserId,
      ministryAccessLevel: accessLevel,
      undo: {
        undoKey: undo.undoKey,
        undoEndsAt: toDate({ instant: undo.endsAt }),
        undoActorId: actorId,
        undoRemovesVolunteer: !target.volunteerId,
      },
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
    facts,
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
          ...facts,
          churchMembershipId: target.memberId,
          ministryMembershipId: membershipId,
          ministryId: target.ministryId,
          accessLevel,
          roleIds: [...roleIds].sort(),
          createdVolunteerProfile: !target.volunteerId,
        } as IdentityAuditDetails,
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
    // After the lock, never in the locking select. An ended membership leads nothing.
    // list-order: one member per user and church (unique)
    const [subject] = await db
      .select({
        id: churchMember.id,
        leads: leadsMinistry({ userId: profile.userId, churchId, ministryId }),
      })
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
      ministryAccessLevel: subject.leads ? 'leader' : 'volunteer',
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
    facts,
    tx,
  }: RemoveUndoneAddInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    // Its Roles, Teams and remaining Availability Checks cascade with it.
    await db
      .delete(ministryMembership)
      .where(
        and(
          eq(ministryMembership.id, target.membershipId),
          withChurchIsolation({ table: ministryMembership, churchId }),
        ),
      );
    await revokeMinistryLeader({
      db,
      churchId,
      ministryIds: [target.ministryId],
      userId: target.subjectUserId,
    });
    // A later add may have placed the same new profile in another Ministry.
    const removeVolunteer =
      target.undo?.removesVolunteer === true &&
      !(await this.holdsAnyMembership({
        db,
        volunteerId: target.volunteerId,
      })) &&
      (await this.deleteFreshVolunteer({
        db,
        churchId,
        volunteerId: target.volunteerId,
      }));
    await db.insert(identityAudit).values({
      churchId,
      actorId,
      subjectId: target.subjectUserId,
      action: 'ministry_membership_add_undone',
      details: {
        ...facts,
        ...membershipFacts({ target }),
        removedVolunteerProfile: removeVolunteer,
      } as IdentityAuditDetails,
      correlationId,
      timestamp: changedAt,
    });
  }

  async findAddFacts({
    churchId,
    membershipId,
    correlationId,
    tx,
  }: FindAddFactsInput): Promise<MembershipAuditFacts> {
    // list-order: the add's one audit row, by its correlation id and membership
    const [added] = await getClient({ db: this.db, tx })
      .select({ details: identityAudit.details })
      .from(identityAudit)
      .where(
        and(
          withChurchIsolation({ table: identityAudit, churchId }),
          eq(identityAudit.correlationId, correlationId),
          eq(identityAudit.action, 'ministry_membership_added'),
          sql`${identityAudit.details}->>'ministryMembershipId' = ${membershipId}`,
        ),
      )
      .limit(1);
    return (added?.details ?? {}) as MembershipAuditFacts;
  }

  /**
   * Deletes the profile the add created, unless a link refuses it: an
   * Assignment already points at it (spec #1545, section 3). In a savepoint,
   * so a refusal leaves the undo's transaction usable and the profile kept.
   */
  private async deleteFreshVolunteer({
    db,
    churchId,
    volunteerId,
  }: DeleteFreshVolunteerInput): Promise<boolean> {
    try {
      await db.transaction(async (savepoint) => {
        await savepoint
          .delete(volunteer)
          .where(
            and(
              eq(volunteer.id, volunteerId),
              withChurchIsolation({ table: volunteer, churchId }),
            ),
          );
      });
      return true;
    } catch (error) {
      if (isRestrictViolation({ error })) return false;
      throw error;
    }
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
      .select({
        leads: isMinistryLeaderForInformationOnly({
          userId: volunteer.userId,
          churchId,
          ministryId: ministryMembership.ministryId,
        }),
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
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
      ministryAccessLevel: found.leads ? 'leader' : 'volunteer',
      roleNames: roles.map(({ name }) => name),
    };
  }
}
