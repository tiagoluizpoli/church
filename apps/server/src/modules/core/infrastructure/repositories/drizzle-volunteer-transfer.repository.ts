import {
  church,
  identityAudit,
  member,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  organization,
  revokeMinistryLeader,
  role,
  user,
  volunteer,
  volunteerTransfer,
} from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { MinistryId } from '../../domain/branded-ids/ministry-id';
import { UserId } from '../../domain/branded-ids/user-id';
import { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type { VolunteerTransferId } from '../../domain/branded-ids/volunteer-transfer-id';
import type {
  ExecuteVolunteerTransferInput,
  ExecuteVolunteerTransferOutcome,
  FindVolunteerTransferInput,
  GetTransferDigestDetailsInput,
  GetTransferImpactInput,
  ListDeletionDigestsInput,
  TransferDigest,
  TransferDigestDetails,
  TransferImpact,
  VolunteerTransferRepository,
  VolunteerTransferResult,
} from '../../domain/contracts/infrastructure/volunteer-transfer.repository';
import {
  isChurchAdmin,
  isMinistryLeaderForInformationOnly,
} from './access-conditions';
import type {
  DrizzleVolunteerTransferRepositoryInput,
  FindExistingTransferInput,
  ListActiveLeaderUserIdsInput,
  ListChurchAdminUserIdsInput,
  VolunteerTransferRow,
} from './drizzle-volunteer-transfer.repository.types';
import { getClient, withChurchIsolation } from './helpers';
import {
  grantMinistryMembershipRoles,
  insertMinistryMembership,
} from './ministry-grant';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * Every step of spec §8.5, inside the caller's transaction. The old
 * `volunteer` row is retired (never moved) and the destination is born fresh;
 * the membership change answers clean up after the ended memberships at
 * step 6 (Scheduling cancels only Assignments whose event time block starts
 * strictly after the commit). The `volunteer_transfer` row is the idempotency key: a replay returns
 * the original result and writes nothing (and selects no digests, so nothing
 * is enqueued twice). One digest is selected per affected Ministry (§8.8,
 * issue #60); the caller enqueues them in this same transaction.
 */
export class DrizzleVolunteerTransferRepository
  implements VolunteerTransferRepository
{
  constructor({ db }: DrizzleVolunteerTransferRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async getTransferImpact({
    userId,
    sourceChurchId,
  }: GetTransferImpactInput): Promise<TransferImpact> {
    const db = getClient({ db: this.db });
    // list-order: the one live volunteer profile per user (unique index)
    const [activeProfile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(volunteer.churchId, sourceChurchId),
          sql`${volunteer.leftAt} is null`,
        ),
      );
    if (!activeProfile) {
      return { sourceVolunteerId: null, endedMemberships: [] };
    }

    const endedMemberships = await db
      .select({ ministryName: ministry.name })
      .from(ministryMembership)
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(ministryMembership.volunteerId, activeProfile.id),
          eq(ministryMembership.churchId, sourceChurchId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));

    return {
      sourceVolunteerId: VolunteerId.from(activeProfile.id),
      endedMemberships,
    };
  }

  async executeTransfer({
    userId,
    ministryInvitationId,
    sourceChurchId,
    destinationChurchId,
    confirmedAt,
    correlationId,
    endMemberships,
    tx,
  }: ExecuteVolunteerTransferInput): Promise<ExecuteVolunteerTransferOutcome> {
    const db = getClient({ db: this.db, tx });

    // 1. Idempotent replay short-circuits before anything is read or locked —
    //    the unique (userId, ministryInvitationId) row is the key (§8.6).
    const existing = await findExistingTransfer({
      db,
      userId,
      ministryInvitationId,
    });
    if (existing) {
      return { kind: 'already-transferred', result: toResult(existing) };
    }

    // 2. Lock the active profile and the memberships about to end.
    // list-order: locks the one live volunteer profile per user (unique index)
    const [activeProfile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(volunteer.churchId, sourceChurchId),
          sql`${volunteer.leftAt} is null`,
        ),
      )
      .for('update');
    if (!activeProfile) {
      // A concurrent confirm for this same invitation may have retired this
      // profile and committed between our step-1 read and this lock: step 1
      // ran unlocked, so it cannot see a writer still in flight. Re-check
      // before reporting failure, so the loser of that race also gets the
      // idempotent replay outcome rather than a false terminal failure.
      const raced = await findExistingTransfer({
        db,
        userId,
        ministryInvitationId,
      });
      if (raced) {
        return { kind: 'already-transferred', result: toResult(raced) };
      }
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    // list-order: locks the memberships that end; ids feed updates and a per-Ministry Set
    const sourceMemberships = await db
      .select({
        id: ministryMembership.id,
        ministryId: ministryMembership.ministryId,
      })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.volunteerId, activeProfile.id),
          eq(ministryMembership.churchId, sourceChurchId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      .for('update');
    // Asked in a statement of its own after the lock: an acceptance this waited
    // for may have made them leader, and the locking select would miss that.
    // list-order: a set of ids; order unused
    const ledBefore = await db
      .select({ id: ministryMembership.ministryId })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.volunteerId, activeProfile.id),
          eq(ministryMembership.churchId, sourceChurchId),
          isMinistryLeaderForInformationOnly({
            userId,
            churchId: sourceChurchId,
            ministryId: ministryMembership.ministryId,
          }),
        ),
      );

    // 3. Re-validate the destination invitation is still redeemable.
    // list-order: locks one invitation by primary key
    const [invitationRow] = await db
      .select({
        status: ministryInvitation.status,
        expiresAt: ministryInvitation.expiresAt,
        ministryId: ministryInvitation.ministryId,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
      })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({
            table: ministryInvitation,
            churchId: destinationChurchId,
          }),
          eq(ministryInvitation.id, ministryInvitationId),
        ),
      )
      .for('update');
    if (
      !invitationRow ||
      invitationRow.status !== 'pending' ||
      invitationRow.expiresAt <= confirmedAt
    ) {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }

    // 3b. The destination Ministry and every invited Role must still be active;
    //     share locks serialize with a concurrent archive. Refusing here, before
    //     any write, leaves the source profile and the invitation untouched.
    // list-order: locks one ministry by primary key
    const [activeMinistry] = await db
      .select({ id: ministry.id })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({
            table: ministry,
            churchId: destinationChurchId,
          }),
          eq(ministry.id, invitationRow.ministryId),
          isNull(ministry.deletedAt),
        ),
      )
      .for('share');
    const invitedRoleIds =
      // list-order: a set of role ids, checked against the active Roles; order unused
      (
        await db
          .select({ roleId: ministryInvitationRole.roleId })
          .from(ministryInvitationRole)
          .where(
            and(
              withChurchIsolation({
                table: ministryInvitationRole,
                churchId: destinationChurchId,
              }),
              eq(
                ministryInvitationRole.ministryInvitationId,
                ministryInvitationId,
              ),
            ),
          )
      ).map(({ roleId }) => roleId);
    const activeRoles =
      invitedRoleIds.length === 0
        ? []
        : await db
            .select({ id: role.id })
            .from(role)
            .where(
              and(
                withChurchIsolation({
                  table: role,
                  churchId: destinationChurchId,
                }),
                eq(role.ministryId, invitationRow.ministryId),
                inArray(role.id, invitedRoleIds),
                isNull(role.archivedAt),
              ),
            )
            .orderBy(asc(role.id))
            .for('share');
    if (!activeMinistry || activeRoles.length !== invitedRoleIds.length) {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }

    // 4. Retire the old profile (successor pointer set in step 9).
    await db
      .update(volunteer)
      .set({ leftAt: confirmedAt })
      .where(eq(volunteer.id, activeProfile.id));

    // 5. Former-Church Ministry Memberships go inactive and their leader grants
    //    go (who led was read at step 2); Role / Team qualification rows and
    //    UnavailableShift records are left untouched.
    const membershipIds = sourceMemberships.map(({ id }) => id);
    if (membershipIds.length > 0) {
      await db
        .update(ministryMembership)
        .set({ status: 'inactive', leftAt: confirmedAt })
        .where(inArray(ministryMembership.id, membershipIds));
      await revokeMinistryLeader({
        db,
        churchId: sourceChurchId,
        ministryIds: sourceMemberships.map(({ ministryId }) => ministryId),
        userId,
      });
    }

    // 6. The membership change answers clean up after the ended memberships
    //    (Scheduling cancels the Assignments whose event time block starts
    //    strictly after the commit, §8.4) and report what they withdrew.
    const withdrawn = await endMemberships({
      volunteerId: VolunteerId.from(activeProfile.id),
      memberships: sourceMemberships.map(({ id, ministryId }) => ({
        membershipId: id,
        ministryId: MinistryId.from(ministryId),
      })),
    });
    const withdrawnAssignmentCount = withdrawn.reduce(
      (count, { assignments }) => count + assignments.length,
      0,
    );

    // 7. Select one digest per affected Ministry (spec §8.8, issue #60) —
    //    affected meaning a Membership ended there or an Assignment was
    //    withdrawn there. Read after step 5, so the departing Volunteer is
    //    never among the remaining leaders. Escalates to ChurchAdmins *only*
    //    when the departing Volunteer was themselves an active leader of that
    //    Ministry and no other active leader remains — not merely because the
    //    Ministry happens to have none (a pre-existing, unrelated state must
    //    never turn an ordinary member's departure into an escalation).
    const wasLeaderOf = new Set(ledBefore.map(({ id }) => id));
    const affectedMinistryIds = new Set<string>([
      ...sourceMemberships.map(({ ministryId }) => ministryId),
      ...withdrawn.map(({ ministryId }) => ministryId),
    ]);
    const digests: TransferDigest[] = [];
    for (const affectedMinistryId of affectedMinistryIds) {
      const leaderUserIds = await listActiveLeaderUserIds({
        db,
        churchId: sourceChurchId,
        ministryId: affectedMinistryId,
      });
      const escalate =
        wasLeaderOf.has(affectedMinistryId) && leaderUserIds.length === 0;
      digests.push({
        kind: escalate
          ? 'transfer_leaderless_ministry'
          : 'transfer_ministry_digest',
        ministryId: MinistryId.from(affectedMinistryId),
        recipientUserIds: escalate
          ? await listChurchAdminUserIds({ db, churchId: sourceChurchId })
          : leaderUserIds,
      });
    }

    // 8. Birth the destination profile — fresh, nothing carried over.
    const [newProfile] = await db
      .insert(volunteer)
      .values({ churchId: destinationChurchId, userId, status: 'active' })
      .returning({ id: volunteer.id });
    if (!newProfile) throw new Error('Destination Volunteer insert failed');
    const newMembershipId = await insertMinistryMembership({
      db,
      churchId: destinationChurchId,
      ministryId: invitationRow.ministryId,
      volunteerId: newProfile.id,
      userId,
      ministryAccessLevel: invitationRow.ministryAccessLevel,
    });
    await grantMinistryMembershipRoles({
      db,
      churchId: destinationChurchId,
      ministryMembershipId: newMembershipId,
      roleIds: invitedRoleIds,
    });

    // 9. Make the retirement chain walkable without an audit query.
    await db
      .update(volunteer)
      .set({ successorVolunteerId: newProfile.id })
      .where(eq(volunteer.id, activeProfile.id));

    // 10. Accept the Ministry Invitation (guarded on `pending`).
    const [accepted] = await db
      .update(ministryInvitation)
      .set({ status: 'accepted', acceptedAt: confirmedAt })
      .where(
        and(
          withChurchIsolation({
            table: ministryInvitation,
            churchId: destinationChurchId,
          }),
          eq(ministryInvitation.id, ministryInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .returning({ id: ministryInvitation.id });
    if (!accepted) {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }

    // 11. The audit + idempotency row.
    const [transferRow] = await db
      .insert(volunteerTransfer)
      .values({
        userId,
        sourceChurchId,
        destinationChurchId,
        sourceVolunteerId: activeProfile.id,
        destinationVolunteerId: newProfile.id,
        ministryInvitationId,
        withdrawnAssignmentCount,
        endedMembershipCount: membershipIds.length,
        confirmedAt,
        correlationId,
      })
      .returning();
    if (!transferRow) throw new Error('volunteer_transfer insert failed');

    // 12. The identity audit act.
    await db.insert(identityAudit).values({
      churchId: destinationChurchId,
      ministryInvitationId,
      actorId: userId,
      action: 'volunteer_transfer',
      correlationId,
      timestamp: confirmedAt,
    });

    return {
      kind: 'transferred',
      result: toResult(transferRow),
      digests,
      grantedMembership: {
        ministryId: MinistryId.from(invitationRow.ministryId),
        ministryMembershipId: newMembershipId,
      },
    };
  }

  async findTransfer({
    userId,
    ministryInvitationId,
  }: FindVolunteerTransferInput): Promise<VolunteerTransferResult | null> {
    const existing = await findExistingTransfer({
      db: this.db,
      userId,
      ministryInvitationId,
    });
    return existing ? toResult(existing) : null;
  }

  async listDeletionDigests({
    churchId,
    userId,
    reopenedMinistryIds,
    tx,
  }: ListDeletionDigestsInput): Promise<TransferDigest[]> {
    const db = getClient({ db: this.db, tx });
    // list-order: a set of ids; order unused
    const led = await db
      .select({ id: ministryMembership.ministryId })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(ministryMembership.churchId, churchId),
          isMinistryLeaderForInformationOnly({
            userId,
            churchId,
            ministryId: ministryMembership.ministryId,
          }),
        ),
      );
    const ledIds = new Set(led.map(({ id }) => id));
    const reopened = new Set<string>(reopenedMinistryIds);
    const others = (ids: UserId[]) => ids.filter((id) => id !== userId);
    const digests: TransferDigest[] = [];
    for (const ministryId of new Set([...reopened, ...ledIds])) {
      const leaderUserIds = others(
        await listActiveLeaderUserIds({ db, churchId, ministryId }),
      );
      // As a transfer escalates: only when they themselves were its last leader.
      if (ledIds.has(ministryId) && leaderUserIds.length === 0) {
        digests.push({
          kind: 'transfer_leaderless_ministry',
          ministryId: MinistryId.from(ministryId),
          recipientUserIds: others(
            await listChurchAdminUserIds({ db, churchId }),
          ),
        });
      } else if (reopened.has(ministryId)) {
        // Unlike a transfer, nobody is told of a Ministry where nothing reopened.
        digests.push({
          kind: 'transfer_ministry_digest',
          ministryId: MinistryId.from(ministryId),
          recipientUserIds: leaderUserIds,
        });
      }
    }
    return digests;
  }

  async getDigestDetails({
    churchId,
    ministryId,
    volunteerId,
    recipientUserId,
  }: GetTransferDigestDetailsInput): Promise<TransferDigestDetails> {
    const db = getClient({ db: this.db });

    // list-order: one ministry by primary key
    const [ministryRow] = await db
      .select({ name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      );
    if (!ministryRow) {
      throw new NotFoundError(
        `Ministry not found for transfer digest: ${ministryId}`,
      );
    }

    // The retired source profile; gone, or never named, once its person
    // deleted their account (spec #1545).
    const [volunteerRow] = volunteerId
      ? // list-order: one volunteer by primary key
        await db
          .select({ name: user.name })
          .from(volunteer)
          .innerJoin(user, eq(user.id, volunteer.userId))
          .where(
            and(
              eq(volunteer.id, volunteerId),
              withChurchIsolation({ table: volunteer, churchId }),
            ),
          )
      : [];

    // list-order: one church by primary key
    const [churchRow] = await db
      .select({ name: organization.name, timezone: church.timezone })
      .from(church)
      .innerJoin(organization, eq(organization.id, church.id))
      .where(eq(church.id, churchId));
    if (!churchRow) {
      throw new NotFoundError(
        `Church not found for transfer digest: ${churchId}`,
      );
    }

    // Membership is rechecked by the email sink; this only names the greeting.
    // list-order: one user by primary key
    const [recipientRow] = await db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, recipientUserId));
    if (!recipientRow) {
      throw new NotFoundError(
        `Recipient not found for transfer digest: ${recipientUserId}`,
      );
    }

    return {
      churchName: churchRow.name,
      churchTimezone: churchRow.timezone,
      recipientName: recipientRow.name,
      ministryName: ministryRow.name,
      volunteerName: volunteerRow?.name ?? null,
    };
  }
}

async function listActiveLeaderUserIds({
  db,
  churchId,
  ministryId,
}: ListActiveLeaderUserIdsInput): Promise<UserId[]> {
  // list-order: digest recipients; each gets its own message, order unused
  const rows = await db
    .select({ userId: volunteer.userId })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(
      and(
        eq(ministryMembership.ministryId, ministryId),
        eq(ministryMembership.churchId, churchId),
        eq(ministryMembership.status, 'active'),
        isMinistryLeaderForInformationOnly({
          userId: volunteer.userId,
          churchId,
          ministryId,
        }),
      ),
    );
  return rows.map(({ userId }) => UserId.from(userId));
}

async function listChurchAdminUserIds({
  db,
  churchId,
}: ListChurchAdminUserIdsInput): Promise<UserId[]> {
  // list-order: digest recipients; each gets its own message, order unused
  const rows = await db
    .select({ userId: member.userId })
    .from(member)
    .where(
      and(
        eq(member.organizationId, churchId),
        isChurchAdmin({ userId: member.userId, churchId }),
      ),
    );
  return rows.map(({ userId }) => UserId.from(userId));
}

/** The `(userId, ministryInvitationId)` idempotency key lookup (spec §8.6). */
async function findExistingTransfer({
  db,
  userId,
  ministryInvitationId,
}: FindExistingTransferInput): Promise<VolunteerTransferRow | undefined> {
  // list-order: one transfer per user and invitation (unique index)
  const [existing] = await db
    .select()
    .from(volunteerTransfer)
    .where(
      and(
        eq(volunteerTransfer.userId, userId),
        eq(volunteerTransfer.ministryInvitationId, ministryInvitationId),
      ),
    );
  return existing;
}

function toResult(row: VolunteerTransferRow): VolunteerTransferResult {
  return {
    volunteerTransferId: row.id as VolunteerTransferId,
    sourceVolunteerId: row.sourceVolunteerId as VolunteerId,
    destinationVolunteerId: row.destinationVolunteerId as VolunteerId,
    withdrawnAssignmentCount: row.withdrawnAssignmentCount,
    endedMembershipCount: row.endedMembershipCount,
  };
}
