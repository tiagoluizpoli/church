import {
  invitation as churchInvitation,
  grantChurchAdmin,
  identityAudit,
  invitationVerificationCode,
  member,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  role,
  volunteer,
} from '@church/db';
import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type {
  AcceptedMinistryGrant,
  AcceptMinistryInvitationInput,
  DeclineChurchInvitationInput,
  DeclineChurchInvitationResult,
  DeclineMinistryInvitationInput,
  IsChurchMemberInput,
  LockInvitedMinistriesInput,
  RecordChurchInvitationAcceptanceInput,
  RecordChurchOnlyPartialAcceptanceInput,
  RedemptionRepository,
} from '../../domain/contracts/infrastructure/redemption.repository';
import type { VolunteerRepository } from '../../domain/contracts/infrastructure/volunteer.repository';
import { CrossChurchVolunteerConflictError } from '../../domain/errors/cross-church-volunteer-conflict';
import { PendingMinistryInvitationNotFoundError } from '../../domain/errors/pending-ministry-invitation-not-found';
import type {
  AssertInvitationGrantScopeInput,
  DrizzleRedemptionRepositoryInput,
  InsertMinistryMembershipInput,
  InsertVolunteerInput,
  LockExistingMinistryMembershipInput,
  PersistedInvitationGrant,
  TopUpMinistryMembershipInput,
} from './drizzle-redemption.repository.types';
import { getClient, withActiveVolunteer, withChurchIsolation } from './helpers';
import {
  grantMinistryMembershipRoles,
  insertMinistryMembership,
} from './ministry-grant';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/**
 * Checkpoint-three persistence only. The application manager owns the
 * transaction so a failed grant rolls back the new Volunteer, Ministry
 * Membership, Role grants, invitation acceptance, and confirmation outbox
 * message together.
 */
export class DrizzleRedemptionRepository implements RedemptionRepository {
  constructor({ db, volunteerRepository }: DrizzleRedemptionRepositoryInput) {
    this.db = db;
    this.volunteerRepository = volunteerRepository;
  }

  private readonly db: AnyDrizzleDb;
  private readonly volunteerRepository: VolunteerRepository;

  async lockInvitedMinistries({
    churchId,
    ministryInvitationIds,
    tx,
  }: LockInvitedMinistriesInput): Promise<MinistryId[]> {
    if (ministryInvitationIds.length === 0) return [];
    const locked = await getClient({ db: this.db, tx })
      .select({ id: ministry.id, deletedAt: ministry.deletedAt })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          inArray(
            ministry.id,
            getClient({ db: this.db, tx })
              .select({ ministryId: ministryInvitation.ministryId })
              .from(ministryInvitation)
              .where(
                and(
                  withChurchIsolation({ table: ministryInvitation, churchId }),
                  inArray(ministryInvitation.id, ministryInvitationIds),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(ministry.id))
      .for('share');
    return locked
      .filter(({ deletedAt }) => deletedAt === null)
      .map(({ id }) => MinistryId.from(id));
  }

  async isChurchMember({
    churchId,
    userId,
    tx,
  }: IsChurchMemberInput): Promise<boolean> {
    // list-order: an existence check by the unique (church, user) pair
    const [membership] = await getClient({ db: this.db, tx })
      .select({ id: member.id })
      .from(member)
      .where(
        and(eq(member.organizationId, churchId), eq(member.userId, userId)),
      )
      .limit(1);
    return Boolean(membership);
  }

  async acceptPendingMinistryInvitation({
    churchId,
    ministryInvitationId,
    userId,
    acceptedAt,
    correlationId,
    auditAction,
    tx,
  }: AcceptMinistryInvitationInput): Promise<AcceptedMinistryGrant> {
    await this.lockInvitedMinistries({
      churchId,
      ministryInvitationIds: [ministryInvitationId],
      tx,
    });
    const db = getClient({ db: this.db, tx });
    const [invitationRow] = await db
      .select({
        status: ministryInvitation.status,
        ministryId: ministryInvitation.ministryId,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
        expiresAt: ministryInvitation.expiresAt,
      })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
        ),
      )
      .limit(1)
      .for('update');
    if (!invitationRow) throw new PendingMinistryInvitationNotFoundError();

    // A retry of a checkpoint that already committed (spec §7.4's monotonic
    // checkpoints): no new grant, no second audit/outbox row — just hand
    // back the Volunteer this same User already holds from that commit.
    if (invitationRow.status === 'accepted') {
      const acceptor = await this.volunteerRepository.findByUserId({
        churchId,
        userId,
        tx,
      });
      if (acceptor)
        return {
          volunteerId: acceptor.id,
          ministryId: MinistryId.from(invitationRow.ministryId),
          ministryMembershipId: null,
        };
      throw new PendingMinistryInvitationNotFoundError();
    }
    if (
      invitationRow.status !== 'pending' ||
      invitationRow.expiresAt <= acceptedAt
    ) {
      throw new PendingMinistryInvitationNotFoundError();
    }
    const invitationGrant: PersistedInvitationGrant = invitationRow;
    // list-order: a set of role ids, checked and granted; order unused
    const invitationRoles = await db
      .select({ roleId: ministryInvitationRole.roleId })
      .from(ministryInvitationRole)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitationRole, churchId }),
          eq(ministryInvitationRole.ministryInvitationId, ministryInvitationId),
        ),
      );
    const roleIds = invitationRoles.map(({ roleId }) => roleId);
    await this.assertInvitationGrantScope({
      db,
      churchId,
      ministryId: invitationGrant.ministryId,
      invitationRoles,
    });

    const currentVolunteerId = await this.lockCurrentVolunteer({
      db,
      churchId,
      userId,
    });
    // Spec §7.5: an active Volunteer profile in another Church makes the
    // one-active-profile rule refuse the Ministry half. Thrown before any
    // write, so Church Membership (granted earlier) stands and the invitation
    // stays `pending` for a later Volunteer Transfer (§8). The partial unique
    // index on `volunteer(user_id) WHERE left_at IS NULL` is the structural
    // backstop under this check.
    if (!currentVolunteerId) {
      const activeElsewhere =
        await this.volunteerRepository.findByUserIdGlobally({ userId, tx });
      if (activeElsewhere && activeElsewhere.churchId !== churchId) {
        throw new CrossChurchVolunteerConflictError({
          sourceChurchId: activeElsewhere.churchId,
        });
      }
    }
    const volunteerId =
      currentVolunteerId ??
      (await this.insertVolunteer({ db, churchId, userId }));

    const existingMembershipId = await this.lockExistingMinistryMembership({
      db,
      churchId,
      volunteerId,
      ministryId: invitationGrant.ministryId,
    });
    const membershipId = existingMembershipId
      ? await this.topUpMinistryMembership({
          db,
          membershipId: existingMembershipId,
          grantedAccessLevel: invitationGrant.ministryAccessLevel,
        })
      : await this.insertMinistryMembership({
          db,
          churchId,
          volunteerId,
          ministryId: invitationGrant.ministryId,
          ministryAccessLevel: invitationGrant.ministryAccessLevel,
        });

    await grantMinistryMembershipRoles({
      db,
      churchId,
      ministryMembershipId: membershipId,
      roleIds,
    });
    const [acceptedInvitation] = await db
      .update(ministryInvitation)
      .set({ status: 'accepted', acceptedAt })
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .returning({ id: ministryInvitation.id });
    if (!acceptedInvitation) {
      throw new PendingMinistryInvitationNotFoundError();
    }
    await db.insert(identityAudit).values({
      churchId,
      ministryInvitationId,
      actorId: userId,
      action: auditAction,
      correlationId,
      timestamp: acceptedAt,
    });
    return {
      volunteerId: volunteerId as VolunteerId,
      ministryId: MinistryId.from(invitationGrant.ministryId),
      ministryMembershipId: membershipId,
    };
  }

  async declineMinistryInvitation({
    churchId,
    ministryInvitationId,
    userId,
    declinedAt,
    correlationId,
    tx,
  }: DeclineMinistryInvitationInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const [declined] = await db
      .update(ministryInvitation)
      .set({ status: 'rejected', declinedAt })
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .returning({ id: ministryInvitation.id });
    if (!declined) throw new PendingMinistryInvitationNotFoundError();
    const parentId = db
      .select({ id: ministryInvitation.churchInvitationId })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, ministryInvitationId));
    // The session-rejected Church half of a chained offer carries the same facts.
    const [rejectedParent] = await db
      .update(churchInvitation)
      .set({ declinedAt, declinedById: userId })
      .where(
        and(
          eq(churchInvitation.id, parentId),
          eq(churchInvitation.status, 'rejected'),
          isNull(churchInvitation.declinedAt),
        ),
      )
      .returning({ id: churchInvitation.id });
    // Declining the whole offer rejects every other Ministry half too (#1576),
    // as the public decline does, so no half is left without its Church half.
    const siblings = rejectedParent
      ? await db
          .update(ministryInvitation)
          .set({ status: 'rejected', declinedAt })
          .where(
            and(
              withChurchIsolation({ table: ministryInvitation, churchId }),
              eq(ministryInvitation.churchInvitationId, rejectedParent.id),
              eq(ministryInvitation.status, 'pending'),
            ),
          )
          .returning({ id: ministryInvitation.id })
      : [];
    await db.insert(identityAudit).values(
      [{ id: ministryInvitationId }, ...siblings].map(({ id }) => ({
        churchId,
        ministryInvitationId: id,
        actorId: userId,
        action: 'decline' as const,
        correlationId,
        timestamp: declinedAt,
      })),
    );
  }

  async declineChurchInvitation({
    churchInvitationId,
    declinedAt,
    tx,
  }: DeclineChurchInvitationInput): Promise<DeclineChurchInvitationResult> {
    const db = getClient({ db: this.db, tx });
    // The conditional update takes the row lock, so a racing acceptance sees
    // the final status and only one of the two ever wins.
    const [declined] = await db
      .update(churchInvitation)
      .set({ status: 'rejected', declinedAt })
      .where(
        and(
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
          gt(churchInvitation.expiresAt, declinedAt),
        ),
      )
      .returning({ id: churchInvitation.id });
    if (!declined) {
      // list-order: one church invitation by primary key
      const [existing] = await db
        .select({ status: churchInvitation.status })
        .from(churchInvitation)
        .where(eq(churchInvitation.id, churchInvitationId));
      return existing?.status === 'rejected'
        ? 'already-declined'
        : 'unavailable';
    }
    await db
      .update(ministryInvitation)
      .set({ status: 'rejected', declinedAt })
      .where(
        and(
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      );
    await db
      .delete(invitationVerificationCode)
      .where(
        eq(invitationVerificationCode.churchInvitationId, churchInvitationId),
      );
    return 'declined';
  }

  async recordChurchInvitationAcceptance({
    churchInvitationId,
    userId,
    acceptedAt,
    tx,
  }: RecordChurchInvitationAcceptanceInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const [accepted] = await db
      .update(churchInvitation)
      .set({ acceptedAt, acceptedById: userId })
      .where(
        and(
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'accepted'),
          isNull(churchInvitation.acceptedAt),
        ),
      )
      .returning({
        churchId: churchInvitation.organizationId,
        offeredAccessRole: churchInvitation.offeredAccessRole,
      });
    if (accepted?.offeredAccessRole !== 'admin') return;
    await grantChurchAdmin({ db, churchId: accepted.churchId, userId });
  }

  async recordChurchOnlyPartialAcceptance({
    churchId,
    ministryInvitationId,
    userId,
    correlationId,
    recordedAt,
    tx,
  }: RecordChurchOnlyPartialAcceptanceInput): Promise<void> {
    await getClient({ db: this.db, tx }).insert(identityAudit).values({
      churchId,
      ministryInvitationId,
      actorId: userId,
      action: 'church_only_partial_acceptance',
      correlationId,
      timestamp: recordedAt,
    });
  }

  /**
   * The person's Volunteer profile in this Church, locked before it is used: a
   * Volunteer Transfer, an undo or a direct add either waits for this
   * acceptance or is seen by it. A profile that left while this waited is no
   * longer current, so it comes back empty. Their order: profile, then membership.
   */
  private async lockCurrentVolunteer({
    db,
    churchId,
    userId,
  }: InsertVolunteerInput): Promise<string | undefined> {
    // list-order: locks the one live volunteer profile per user (unique index)
    const [profile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          withChurchIsolation({ table: volunteer, churchId }),
          withActiveVolunteer(volunteer),
        ),
      )
      .for('no key update');
    return profile?.id;
  }

  private async insertVolunteer({
    db,
    churchId,
    userId,
  }: InsertVolunteerInput): Promise<string> {
    const [createdVolunteer] = await db
      .insert(volunteer)
      .values({ churchId, userId })
      .returning({ id: volunteer.id });
    if (!createdVolunteer) throw new Error('Volunteer insert failed');
    return createdVolunteer.id;
  }

  /**
   * Scoped to `status = 'active'` — an inactive/left membership is not
   * "existing access" to preserve; acceptance grants a fresh one instead.
   */
  private async lockExistingMinistryMembership({
    db,
    churchId,
    volunteerId,
    ministryId,
  }: LockExistingMinistryMembershipInput): Promise<string | undefined> {
    const [row] = await db
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .where(
        and(
          withChurchIsolation({ table: ministryMembership, churchId }),
          eq(ministryMembership.volunteerId, volunteerId),
          eq(ministryMembership.ministryId, ministryId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      .limit(1)
      .for('no key update');
    return row?.id;
  }

  /** Existing access is never reduced: a volunteer offer leaves a leader alone. */
  private async topUpMinistryMembership({
    db,
    membershipId,
    grantedAccessLevel,
  }: TopUpMinistryMembershipInput): Promise<string> {
    if (grantedAccessLevel === 'leader') {
      await db
        .update(ministryMembership)
        .set({ ministryAccessLevel: 'leader' })
        .where(eq(ministryMembership.id, membershipId));
    }
    return membershipId;
  }

  private async insertMinistryMembership({
    db,
    churchId,
    volunteerId,
    ministryId,
    ministryAccessLevel,
  }: InsertMinistryMembershipInput): Promise<string> {
    return insertMinistryMembership({
      db,
      churchId,
      ministryId,
      volunteerId,
      ministryAccessLevel,
    });
  }

  private async assertInvitationGrantScope({
    db,
    churchId,
    ministryId,
    invitationRoles,
  }: AssertInvitationGrantScopeInput): Promise<void> {
    const [scopedMinistry] = await db
      .select({ id: ministry.id })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          eq(ministry.id, ministryId),
          isNull(ministry.deletedAt),
        ),
      )
      .limit(1)
      // Serializes with a concurrent archive (see `MinistryRepository.lockActive`).
      .for('share');
    if (!scopedMinistry) throw new PendingMinistryInvitationNotFoundError();

    const roleIds = invitationRoles.map(({ roleId }) => roleId);
    if (roleIds.length === 0) return;
    const scopedRoles = await db
      .select({ id: role.id })
      .from(role)
      .where(
        and(
          withChurchIsolation({ table: role, churchId }),
          eq(role.ministryId, ministryId),
          inArray(role.id, roleIds),
          isNull(role.archivedAt),
        ),
      )
      .orderBy(asc(role.id))
      // Serializes with a concurrent Role archive (see `RoleRepository.lockActiveForUse`).
      .for('share');
    if (scopedRoles.length !== roleIds.length) {
      throw new PendingMinistryInvitationNotFoundError();
    }
  }
}
