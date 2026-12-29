import {
  church,
  invitation as churchInvitation,
  member,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  organization,
  outboxMessage,
  role,
  user,
  volunteer,
} from '@church/db';
import type { OutboxMessageStatus } from '@lunalabs/notifications';
import {
  addMilliseconds,
  fromDate,
  now,
  nowAsDate,
  toDate,
} from '@lunalabs/time';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import { ChurchInvitationId } from '../../domain/branded-ids/church-invitation-id';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { MinistryInvitationId } from '../../domain/branded-ids/ministry-invitation-id';
import type { RoleId } from '../../domain/branded-ids/role-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type {
  AcquireChurchOfferLockInput,
  AcquireMintLockInput,
  AlignPairedExpiryInput,
  ApplyChurchResendInput,
  ApplyResendInput,
  CancelChurchInvitationInput,
  CancelMinistryInvitationInput,
  ChurchInvitationAccessLevel,
  ChurchInvitationContext,
  ChurchInvitationStatus,
  ChurchInvitationSummary,
  CreateChurchInvitationInput,
  CreateMinistryInvitationInput,
  EnqueueOutboxMessageInput,
  FindByIdInput,
  FindChurchInvitationContextInput,
  FindChurchMemberByEmailInput,
  FindLatestOutboxStatusForMinistryInvitationInput,
  FindMinistryInvitationContextInput,
  FindPendingChurchInvitationByEmailInput,
  FindPendingChurchOfferInput,
  FindPendingForAddressInput,
  FindPendingSiblingMinistryInvitationsInput,
  FindPublicRedemptionPreviewInput,
  FindRedemptionBundleInput,
  HasActiveMinistryMembershipInput,
  IsChurchInvitationAddressedToUserInput,
  IsInvitationAddressedToUserInput,
  ListOpenInvitationIdsInput,
  ListPendingInMinistryInput,
  LockChurchInvitationInput,
  LockedChurchInvitation,
  LockMinistryInvitationInput,
  LockPendingHalvesInput,
  MinistryInvitationContext,
  MinistryInvitationRepository,
  PendingChurchOffer,
  PendingMinistryInvitationHalf,
  PendingMinistryInvitationReference,
  ResolveRecipientEmailInput,
  SupersedeUnsentChainedOutboxInput,
  UpgradeChurchInvitationToAdminInput,
  VolunteersInAnotherChurchInput,
} from '../../domain/contracts/infrastructure/ministry-invitation.repository';
import type {
  PublicRedemptionMinistry,
  PublicRedemptionPreview,
} from '../../domain/entities/public-redemption-preview';
import type {
  RedemptionBundle,
  RedemptionBundleMinistry,
} from '../../domain/entities/redemption-bundle';
import { PendingChurchInvitationExistsError } from '../../domain/errors/pending-church-invitation-exists';
import { PendingMinistryInvitationExistsError } from '../../domain/errors/pending-ministry-invitation-exists';
import { resolveInvitationEmail } from '../../domain/services/invitations/resolve-invitation-email';
import { mapMinistryInvitation } from '../mappers/ministry-invitation.mapper';
import type {
  ChurchAccessLevelOfInput,
  DrizzleMinistryInvitationRepositoryInput,
  HydrateMinistryInvitationInput,
} from './drizzle-ministry-invitation.repository.types';
import { currentEmailDeliveryMode } from './drizzle-runtime-configuration.repository';
import { getClient, isValidUuid, withChurchIsolation } from './helpers';
import { isUniqueViolation } from './unique-violation';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const inviter = alias(user, 'inviter');

/** The database backstops behind the locked duplicate recheck. */
const PENDING_HALF_CONSTRAINTS = [
  'ministry_invitation_ministry_invitee_pending_idx',
  'ministry_invitation_ministry_church_invitation_pending_idx',
];

/** The Church Access Level a Church Invitation grants on acceptance. */
function churchAccessLevelOf({
  offeredAccessRole,
}: ChurchAccessLevelOfInput): ChurchInvitationAccessLevel {
  return offeredAccessRole === 'admin' ? 'admin' : 'member';
}

export class DrizzleMinistryInvitationRepository
  implements MinistryInvitationRepository
{
  constructor({ db, config }: DrizzleMinistryInvitationRepositoryInput) {
    this.db = db;
    this.churchInvitationTtlMs = config.churchInvitation.ttlMs;
  }

  private readonly db: AnyDrizzleDb;
  private readonly churchInvitationTtlMs: number;

  async acquireMintLock(input: AcquireMintLockInput): Promise<void> {
    const { ministryId, email, tx } = input;
    await getClient({ db: this.db, tx }).execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${ministryId}:${email}`}))`,
    );
  }

  async acquireChurchOfferLock(
    input: AcquireChurchOfferLockInput,
  ): Promise<void> {
    const { churchId, email, tx } = input;
    await getClient({ db: this.db, tx }).execute(
      sql`select pg_advisory_xact_lock(hashtext(${`church-offer:${churchId}:${email}`}))`,
    );
  }

  async findChurchMemberByEmail(
    input: FindChurchMemberByEmailInput,
  ): Promise<UserId | null> {
    const { churchId, email, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .select({ userId: member.userId })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(member.organizationId, churchId),
          eq(sql`lower(${user.email})`, email),
        ),
      )
      .limit(1);
    return row ? (row.userId as UserId) : null;
  }

  async volunteersInAnotherChurch({
    churchId,
    userId,
    tx,
  }: VolunteersInAnotherChurchInput): Promise<boolean> {
    // list-order: existence check, one row is enough
    const [row] = await getClient({ db: this.db, tx })
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          ne(volunteer.churchId, churchId),
          isNull(volunteer.leftAt),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async findPendingForAddress(
    input: FindPendingForAddressInput,
  ): Promise<PendingMinistryInvitationReference | null> {
    const { churchId, ministryId, email, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .select({
        id: ministryInvitation.id,
        createdAt: ministryInvitation.createdAt,
      })
      .from(ministryInvitation)
      .leftJoin(user, eq(user.id, ministryInvitation.inviteeUserId))
      .leftJoin(
        churchInvitation,
        eq(churchInvitation.id, ministryInvitation.churchInvitationId),
      )
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.ministryId, ministryId),
          eq(ministryInvitation.status, 'pending'),
          or(
            eq(sql`lower(${user.email})`, email),
            eq(sql`lower(${churchInvitation.email})`, email),
          ),
        ),
      )
      .orderBy(asc(ministryInvitation.createdAt), asc(ministryInvitation.id))
      .limit(1);
    return row
      ? { id: row.id, createdAt: fromDate({ date: row.createdAt }) }
      : null;
  }

  async lockMinistryInvitation(input: LockMinistryInvitationInput) {
    const { churchId, ministryInvitationId, tx } = input;
    if (!isValidUuid(ministryInvitationId)) return null;
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
        ),
      )
      .limit(1)
      .for('update');
    if (!row) return null;
    return this.hydrate({ row, tx });
  }

  async lockChurchInvitation({
    churchId,
    churchInvitationId,
    tx,
  }: LockChurchInvitationInput): Promise<LockedChurchInvitation | null> {
    const [row] = await getClient({ db: this.db, tx })
      .select({
        status: churchInvitation.status,
        offeredAccessRole: churchInvitation.offeredAccessRole,
        lastResendAt: churchInvitation.lastResendAt,
        resendCount: churchInvitation.resendCount,
        resendWindowStartedAt: churchInvitation.resendWindowStartedAt,
      })
      .from(churchInvitation)
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
        ),
      )
      .limit(1)
      .for('update');
    if (!row) return null;
    const { offeredAccessRole, ...facts } = row;
    return {
      ...facts,
      status: row.status as ChurchInvitationStatus,
      churchAccessLevel: churchAccessLevelOf({ offeredAccessRole }),
      lastResendAt: row.lastResendAt
        ? fromDate({ date: row.lastResendAt })
        : undefined,
      resendWindowStartedAt: row.resendWindowStartedAt
        ? fromDate({ date: row.resendWindowStartedAt })
        : undefined,
    };
  }

  async applyChurchResend({
    churchId,
    churchInvitationId,
    throttle,
    tx,
  }: ApplyChurchResendInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(churchInvitation)
      .set(throttle)
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
        ),
      );
  }

  async cancelMinistryInvitation({
    churchId,
    ministryInvitationId,
    revocation,
    tx,
  }: CancelMinistryInvitationInput): Promise<boolean> {
    const { actorId, at, reason } = revocation;
    const canceled = await getClient({ db: this.db, tx })
      .update(ministryInvitation)
      .set({
        status: 'canceled',
        canceledAt: at,
        canceledById: actorId,
        cancelReason: reason,
      })
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .returning({ id: ministryInvitation.id });
    return canceled.length > 0;
  }

  async cancelChurchInvitation({
    churchId,
    churchInvitationId,
    revocation,
    tx,
  }: CancelChurchInvitationInput): Promise<boolean> {
    const { actorId, at, reason } = revocation;
    const canceled = await getClient({ db: this.db, tx })
      .update(churchInvitation)
      .set({
        status: 'canceled',
        canceledAt: at,
        canceledById: actorId,
        cancelReason: reason,
      })
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
        ),
      )
      .returning({ id: churchInvitation.id });
    return canceled.length > 0;
  }

  async lockPendingHalves({
    churchId,
    churchInvitationId,
    tx,
  }: LockPendingHalvesInput): Promise<string[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ id: ministryInvitation.id })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .orderBy(ministryInvitation.id)
      .for('update');
    return rows.map(({ id }) => id);
  }

  async listPendingInMinistry({
    churchId,
    ministryId,
    tx,
  }: ListPendingInMinistryInput): Promise<PendingMinistryInvitationHalf[]> {
    return getClient({ db: this.db, tx })
      .select({
        id: ministryInvitation.id,
        churchInvitationId: ministryInvitation.churchInvitationId,
      })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.ministryId, ministryId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .orderBy(
        sql`${ministryInvitation.churchInvitationId} NULLS LAST`,
        ministryInvitation.id,
      );
  }

  async listOpenIds({
    churchId,
    ministryInvitationIds,
  }: ListOpenInvitationIdsInput): Promise<string[]> {
    const rows = await this.db
      .select({ id: ministryInvitation.id })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          inArray(ministryInvitation.id, ministryInvitationIds),
          eq(ministryInvitation.status, 'pending'),
          gt(ministryInvitation.expiresAt, nowAsDate()),
        ),
      )
      .orderBy(asc(ministryInvitation.id));
    return rows.map(({ id }) => id);
  }

  async findById(input: FindByIdInput) {
    const { churchId, ministryInvitationId, tx } = input;
    if (!isValidUuid(ministryInvitationId)) return null;
    const [row] = await getClient({ db: this.db, tx })
      .select()
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, ministryInvitationId),
        ),
      )
      .limit(1);
    if (!row) return null;
    return this.hydrate({ row, tx });
  }

  async resolveRecipientEmail(
    input: ResolveRecipientEmailInput,
  ): Promise<string> {
    const { ministryInvitation: invitation, tx } = input;
    const db = getClient({ db: this.db, tx });

    if (invitation.inviteeUserId) {
      const [row] = await db
        .select({ email: user.email })
        .from(user)
        .where(eq(user.id, invitation.inviteeUserId))
        .limit(1);
      if (!row)
        throw new Error('Invitee user not found for ministry invitation');
      return row.email;
    }

    const [row] = await db
      .select({ email: churchInvitation.email })
      .from(churchInvitation)
      .where(eq(churchInvitation.id, invitation.churchInvitationId as string))
      .limit(1);
    if (!row) {
      throw new Error(
        'Chained church invitation not found for ministry invitation',
      );
    }
    return row.email;
  }

  async findPublicRedemptionPreview({
    churchInvitationId,
    now,
  }: FindPublicRedemptionPreviewInput): Promise<PublicRedemptionPreview | null> {
    if (!isValidUuid(churchInvitationId)) return null;
    // list-order: one church invitation by primary key
    const [found] = await this.db
      .select({
        churchId: churchInvitation.organizationId,
        email: churchInvitation.email,
        offeredAccessRole: churchInvitation.offeredAccessRole,
        churchName: organization.name,
        expiresAt: churchInvitation.expiresAt,
        inviterName: user.name,
      })
      .from(churchInvitation)
      .innerJoin(
        organization,
        eq(organization.id, churchInvitation.organizationId),
      )
      // Only a Church Member is named: never the Platform Operator, who invites the first Admin.
      .leftJoin(
        member,
        and(
          eq(member.organizationId, churchInvitation.organizationId),
          eq(member.userId, churchInvitation.inviterId),
        ),
      )
      .leftJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
          gt(churchInvitation.expiresAt, now),
        ),
      );
    if (!found) return null;
    return {
      churchId: found.churchId as ChurchId,
      churchInvitationId,
      email: found.email,
      churchName: found.churchName,
      churchAccessLevel: churchAccessLevelOf(found),
      expiresAt: found.expiresAt,
      inviterName: found.inviterName,
      ministries: await this.findPendingPairedMinistries({
        churchInvitationId,
        now,
      }),
    };
  }

  /** Every pending, unexpired Ministry half paired with the Church Invitation, newest first. */
  private async findPendingPairedMinistries({
    churchInvitationId,
    now,
  }: FindPublicRedemptionPreviewInput): Promise<PublicRedemptionMinistry[]> {
    const rows = await this.db
      .select({
        ministryInvitationId: ministryInvitation.id,
        ministryName: ministry.name,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
        roleName: role.name,
      })
      .from(ministryInvitation)
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      .leftJoin(
        ministryInvitationRole,
        eq(ministryInvitationRole.ministryInvitationId, ministryInvitation.id),
      )
      .leftJoin(role, eq(role.id, ministryInvitationRole.roleId))
      .where(
        and(
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          eq(ministryInvitation.status, 'pending'),
          gt(ministryInvitation.expiresAt, now),
        ),
      )
      .orderBy(
        desc(ministryInvitation.createdAt),
        asc(ministryInvitation.id),
        asc(role.name),
        asc(role.id),
      );
    const halves = new Map<string, PublicRedemptionMinistry>();
    for (const row of rows) {
      const half = halves.get(row.ministryInvitationId) ?? {
        ministryInvitationId: row.ministryInvitationId as MinistryInvitationId,
        ministryName: row.ministryName,
        ministryAccessLevel: row.ministryAccessLevel,
        roleNames: [],
      };
      if (row.roleName) half.roleNames.push(row.roleName);
      halves.set(row.ministryInvitationId, half);
    }
    return [...halves.values()];
  }

  async findPendingSiblingMinistryInvitationIds({
    churchInvitationId,
    exceptMinistryInvitationId,
    now,
    tx,
  }: FindPendingSiblingMinistryInvitationsInput): Promise<string[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({ id: ministryInvitation.id })
      .from(ministryInvitation)
      .where(
        and(
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          ne(ministryInvitation.id, exceptMinistryInvitationId),
          eq(ministryInvitation.status, 'pending'),
          gt(ministryInvitation.expiresAt, now),
        ),
      )
      .orderBy(asc(ministryInvitation.createdAt), asc(ministryInvitation.id));
    return rows.map((row) => row.id);
  }

  async findMinistryInvitationContext({
    ministryInvitationId,
    tx,
  }: FindMinistryInvitationContextInput): Promise<MinistryInvitationContext | null> {
    if (!isValidUuid(ministryInvitationId)) return null;
    const db = getClient({ db: this.db, tx });
    const rows = await db
      .select({
        invitation: ministryInvitation,
        churchInvitationStatus: churchInvitation.status,
        churchInvitationEmail: churchInvitation.email,
        inviteeEmail: user.email,
        churchName: organization.name,
        churchTimeZone: church.timezone,
        ministryName: ministry.name,
        inviterName: inviter.name,
        roleId: role.id,
        roleName: role.name,
      })
      .from(ministryInvitation)
      .innerJoin(church, eq(church.id, ministryInvitation.churchId))
      // Left: an offer whose sender deleted their account stays valid.
      .leftJoin(inviter, eq(inviter.id, ministryInvitation.inviterId))
      .innerJoin(organization, eq(organization.id, church.id))
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      .leftJoin(
        churchInvitation,
        eq(churchInvitation.id, ministryInvitation.churchInvitationId),
      )
      .leftJoin(user, eq(user.id, ministryInvitation.inviteeUserId))
      .leftJoin(
        ministryInvitationRole,
        eq(ministryInvitationRole.ministryInvitationId, ministryInvitation.id),
      )
      .leftJoin(role, eq(role.id, ministryInvitationRole.roleId))
      .where(eq(ministryInvitation.id, ministryInvitationId))
      .orderBy(asc(sql`lower(${role.name})`), asc(role.id));
    const first = rows[0];
    if (!first) return null;
    const roleIds = rows.flatMap((row) =>
      row.roleId ? [row.roleId as RoleId] : [],
    );
    const email = resolveInvitationEmail({
      inviteeEmail: first.inviteeEmail,
      churchInvitationEmail: first.churchInvitationEmail,
    });
    return {
      ministryInvitation: mapMinistryInvitation({
        row: first.invitation,
        roleIds,
      }),
      churchInvitationStatus: (first.churchInvitationStatus ?? undefined) as
        | 'pending'
        | 'accepted'
        | 'rejected'
        | 'canceled'
        | undefined,
      email,
      churchName: first.churchName,
      churchTimeZone: first.churchTimeZone,
      ministryName: first.ministryName,
      roleNames: rows.flatMap((row) => (row.roleName ? [row.roleName] : [])),
      inviterName: first.inviterName,
      acceptedAt: first.invitation.acceptedAt,
    };
  }

  async findRedemptionBundle(
    input: FindRedemptionBundleInput,
  ): Promise<RedemptionBundle> {
    const { now, tx } = input;
    const db = getClient({ db: this.db, tx });
    const { churchId, churchInvitationId } =
      'churchInvitation' in input
        ? input.churchInvitation
        : input.ministryInvitation;
    // A Church Invitation entry always has its id, so only a standalone half lands here.
    const standaloneMinistryInvitationId =
      'ministryInvitation' in input ? input.ministryInvitation.id : '';
    const [parent] = churchInvitationId
      ? // list-order: one church invitation by primary key
        await db
          .select({
            status: churchInvitation.status,
            offeredAccessRole: churchInvitation.offeredAccessRole,
            expiresAt: churchInvitation.expiresAt,
          })
          .from(churchInvitation)
          .where(
            and(
              eq(churchInvitation.organizationId, churchId),
              eq(churchInvitation.id, churchInvitationId),
            ),
          )
      : [];
    const churchHalf = parent?.status === 'pending' ? parent : null;
    const churchAccessLevel = churchHalf
      ? churchAccessLevelOf(churchHalf)
      : null;
    // A chained offer is every pending half of its Church Invitation; a
    // standalone Ministry offer stays alone.
    const offerScope = churchInvitationId
      ? eq(ministryInvitation.churchInvitationId, churchInvitationId)
      : eq(ministryInvitation.id, standaloneMinistryInvitationId);
    const rows = await db
      .select({
        ministryInvitationId: ministryInvitation.id,
        ministryId: ministryInvitation.ministryId,
        ministryName: ministry.name,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
        expiresAt: ministryInvitation.expiresAt,
        inviterName: user.name,
        roleId: role.id,
        roleName: role.name,
      })
      .from(ministryInvitation)
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      // Left: a half whose sender deleted their account is still granted.
      .leftJoin(user, eq(user.id, ministryInvitation.inviterId))
      .leftJoin(
        ministryInvitationRole,
        eq(ministryInvitationRole.ministryInvitationId, ministryInvitation.id),
      )
      .leftJoin(role, eq(role.id, ministryInvitationRole.roleId))
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          offerScope,
          eq(ministryInvitation.status, 'pending'),
          gt(ministryInvitation.expiresAt, now),
        ),
      )
      .orderBy(
        asc(ministryInvitation.createdAt),
        asc(ministryInvitation.id),
        asc(role.name),
        asc(role.id),
      );
    const halves = new Map<string, RedemptionBundleMinistry>();
    for (const row of rows) {
      const half = halves.get(row.ministryInvitationId) ?? {
        ministryInvitationId: row.ministryInvitationId as MinistryInvitationId,
        ministryId: row.ministryId as MinistryId,
        ministryName: row.ministryName,
        ministryAccessLevel: row.ministryAccessLevel,
        roleIds: [],
        roleNames: [],
        inviterName: row.inviterName,
        expiresAt: row.expiresAt,
      };
      if (row.roleId && row.roleName) {
        half.roleIds.push(row.roleId as RoleId);
        half.roleNames.push(row.roleName);
      }
      halves.set(row.ministryInvitationId, half);
    }
    return {
      churchAccessLevel,
      churchExpiresAt: churchHalf?.expiresAt ?? null,
      ministries: [...halves.values()],
    };
  }

  async findChurchInvitationContext({
    churchInvitationId,
    tx,
  }: FindChurchInvitationContextInput): Promise<ChurchInvitationContext | null> {
    if (!isValidUuid(churchInvitationId)) return null;
    // list-order: one church invitation by primary key
    const [row] = await getClient({ db: this.db, tx })
      .select({
        churchId: churchInvitation.organizationId,
        churchName: organization.name,
        email: churchInvitation.email,
        status: churchInvitation.status,
        offeredAccessRole: churchInvitation.offeredAccessRole,
        expiresAt: churchInvitation.expiresAt,
        inviterName: user.name,
      })
      .from(churchInvitation)
      .innerJoin(
        organization,
        eq(organization.id, churchInvitation.organizationId),
      )
      // Only a Church Member is named, as on the public page.
      .leftJoin(
        member,
        and(
          eq(member.organizationId, churchInvitation.organizationId),
          eq(member.userId, churchInvitation.inviterId),
        ),
      )
      .leftJoin(user, eq(user.id, member.userId))
      .where(eq(churchInvitation.id, churchInvitationId));
    if (!row) return null;
    return {
      churchId: row.churchId as ChurchId,
      churchName: row.churchName,
      email: row.email,
      status: row.status as ChurchInvitationStatus,
      churchAccessLevel: churchAccessLevelOf(row),
      expiresAt: row.expiresAt,
      inviterName: row.inviterName,
    };
  }

  async isInvitationAddressedToUser({
    ministryInvitation: invitation,
    userId,
    tx,
  }: IsInvitationAddressedToUserInput): Promise<boolean> {
    if (invitation.inviteeUserId) return invitation.inviteeUserId === userId;
    return this.isChurchInvitationAddressedToUser({
      churchInvitationId: ChurchInvitationId.from(
        invitation.churchInvitationId as string,
      ),
      userId,
      tx,
    });
  }

  async isChurchInvitationAddressedToUser({
    churchInvitationId,
    userId,
    tx,
  }: IsChurchInvitationAddressedToUserInput): Promise<boolean> {
    const db = getClient({ db: this.db, tx });
    const [row] = await db
      .select({ id: user.id })
      .from(churchInvitation)
      .innerJoin(user, eq(user.email, churchInvitation.email))
      .where(
        and(eq(churchInvitation.id, churchInvitationId), eq(user.id, userId)),
      )
      .limit(1);
    return row != null;
  }

  async hasActiveMinistryMembership(
    input: HasActiveMinistryMembershipInput,
  ): Promise<boolean> {
    const { churchId, ministryId, userId, tx } = input;
    const db = getClient({ db: this.db, tx });
    const [row] = await db
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(volunteer.churchId, churchId),
          eq(ministryMembership.ministryId, ministryId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      .limit(1);
    return row != null;
  }

  async findPendingChurchInvitationByEmail(
    input: FindPendingChurchInvitationByEmailInput,
  ): Promise<ChurchInvitationSummary | null> {
    const { churchId, email, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .select({
        id: churchInvitation.id,
        expiresAt: churchInvitation.expiresAt,
        offeredAccessRole: churchInvitation.offeredAccessRole,
      })
      .from(churchInvitation)
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(sql`lower(${churchInvitation.email})`, email),
          eq(churchInvitation.status, 'pending'),
        ),
      )
      .limit(1)
      .for('update');
    if (!row) return null;
    return {
      id: row.id,
      expiresAt: row.expiresAt,
      churchAccessLevel: churchAccessLevelOf(row),
    };
  }

  async createChurchInvitation(
    input: CreateChurchInvitationInput,
  ): Promise<ChurchInvitationSummary> {
    const { churchId, email, inviterId, churchAccessLevel, tx } = input;
    const id = crypto.randomUUID();
    const expiresAtInstant = addMilliseconds({
      instant: now(),
      milliseconds: this.churchInvitationTtlMs,
    });
    const expiresAt = toDate({ instant: expiresAtInstant });
    await getClient({ db: this.db, tx })
      .insert(churchInvitation)
      .values({
        id,
        organizationId: churchId,
        email,
        betterAuthRole: 'member',
        offeredAccessRole: churchAccessLevel === 'admin' ? 'admin' : null,
        status: 'pending',
        expiresAt,
        inviterId,
      })
      .catch((error: unknown) => {
        if (
          isUniqueViolation({
            error,
            constraint: 'invitation_organization_email_pending_idx',
          })
        ) {
          throw new PendingChurchInvitationExistsError();
        }
        throw error;
      });
    return { id, expiresAt, churchAccessLevel };
  }

  async upgradeChurchInvitationToAdmin({
    churchId,
    churchInvitationId,
    tx,
  }: UpgradeChurchInvitationToAdminInput): Promise<void> {
    const upgraded = await getClient({ db: this.db, tx })
      .update(churchInvitation)
      .set({ offeredAccessRole: 'admin' })
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
        ),
      )
      .returning({ id: churchInvitation.id });
    // The caller holds the row lock, so this only fires on a broken invariant.
    if (upgraded.length === 0) {
      throw new Error('Church invitation is no longer pending for upgrade');
    }
  }

  async findPendingChurchOffer({
    churchId,
    churchInvitationId,
  }: FindPendingChurchOfferInput): Promise<PendingChurchOffer | null> {
    const [offer] = await this.db
      .select({
        email: churchInvitation.email,
        offeredAccessRole: churchInvitation.offeredAccessRole,
        expiresAt: churchInvitation.expiresAt,
      })
      .from(churchInvitation)
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
        ),
      )
      .limit(1);
    if (!offer) return null;
    const halves = await this.db
      .select({ id: ministryInvitation.id })
      .from(ministryInvitation)
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .orderBy(asc(ministryInvitation.createdAt), asc(ministryInvitation.id));
    return {
      email: offer.email,
      churchAccessLevel: churchAccessLevelOf(offer),
      expiresAt: offer.expiresAt,
      pendingMinistryInvitationIds: halves.map((half) => half.id),
    };
  }

  async create(input: CreateMinistryInvitationInput) {
    const {
      churchId,
      ministryId,
      ministryAccessLevel,
      inviterId,
      inviteeUserId,
      churchInvitationId,
      roleIds,
      expiresAt,
      tx,
    } = input;
    const db = getClient({ db: this.db, tx });

    const [row] = await db
      .insert(ministryInvitation)
      .values({
        churchId,
        ministryId,
        ministryAccessLevel,
        inviterId,
        inviteeUserId,
        churchInvitationId,
        expiresAt,
        createdAt: nowAsDate(),
      })
      .returning()
      .catch((error: unknown) => {
        if (
          PENDING_HALF_CONSTRAINTS.some((constraint) =>
            isUniqueViolation({ error, constraint }),
          )
        ) {
          throw new PendingMinistryInvitationExistsError({});
        }
        throw error;
      });
    if (!row) throw new Error('Ministry invitation insert failed');

    if (roleIds.length > 0) {
      await db.insert(ministryInvitationRole).values(
        roleIds.map((roleId) => ({
          churchId,
          ministryInvitationId: row.id,
          roleId,
        })),
      );
    }

    return mapMinistryInvitation({ row, roleIds });
  }

  async alignPairedExpiry({
    churchId,
    churchInvitationId,
    expiresAt,
    tx,
  }: AlignPairedExpiryInput): Promise<boolean> {
    const db = getClient({ db: this.db, tx });
    const parent = await db
      .update(churchInvitation)
      .set({ expiresAt })
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.id, churchInvitationId),
          eq(churchInvitation.status, 'pending'),
        ),
      )
      .returning({ id: churchInvitation.id });
    if (parent.length === 0) return false;
    await db
      .update(ministryInvitation)
      .set({ expiresAt })
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.churchInvitationId, churchInvitationId),
          eq(ministryInvitation.status, 'pending'),
        ),
      );
    return true;
  }

  async findLatestStatusForMinistryInvitation(
    input: FindLatestOutboxStatusForMinistryInvitationInput,
  ): Promise<OutboxMessageStatus | null> {
    const { churchId, ministryInvitationId, tx } = input;
    const [row] = await getClient({ db: this.db, tx })
      .select({ status: outboxMessage.status })
      .from(outboxMessage)
      .where(
        and(
          withChurchIsolation({ table: outboxMessage, churchId }),
          or(
            and(
              eq(outboxMessage.kind, 'invitation.chained'),
              sql`${outboxMessage.payload} ->> 'ministryInvitationId' = ${ministryInvitationId}`,
            ),
            and(
              eq(outboxMessage.kind, 'notification'),
              sql`${outboxMessage.payload} ->> 'kind' = 'ministry_invitation'`,
              sql`${outboxMessage.payload} -> 'data' ->> 'ministryInvitationId' = ${ministryInvitationId}`,
            ),
            // An admin-upgraded pair is delivered by its Church offer's one T1.
            and(
              eq(outboxMessage.kind, 'invitation.church-bootstrap'),
              sql`${outboxMessage.payload} ->> 'churchInvitationId' IN (SELECT ${ministryInvitation.churchInvitationId} FROM ${ministryInvitation} WHERE ${ministryInvitation.id}::text = ${ministryInvitationId})`,
            ),
          ),
        ),
      )
      .orderBy(desc(outboxMessage.createdAt), desc(outboxMessage.id))
      .limit(1);
    return row?.status ?? null;
  }

  async supersedeUnsentChainedOutbox({
    churchId,
    churchInvitationId,
    tx,
  }: SupersedeUnsentChainedOutboxInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(outboxMessage)
      .set({
        status: 'failed',
        lastError: 'Superseded by the Church offer T1 after an admin upgrade',
      })
      .where(
        and(
          eq(outboxMessage.churchId, churchId),
          eq(outboxMessage.kind, 'invitation.chained'),
          eq(outboxMessage.status, 'pending'),
          sql`${outboxMessage.payload}->>'churchInvitationId' = ${churchInvitationId}`,
        ),
      );
  }

  async applyResend(input: ApplyResendInput) {
    const {
      churchId,
      ministryInvitation: invitation,
      expiresAt,
      throttle,
      tx,
    } = input;
    const db = getClient({ db: this.db, tx });
    const [row] = await db
      .update(ministryInvitation)
      .set({
        expiresAt,
        lastResendAt: throttle.lastResendAt,
        resendCount: throttle.resendCount,
        resendWindowStartedAt: throttle.resendWindowStartedAt,
      })
      .where(
        and(
          withChurchIsolation({ table: ministryInvitation, churchId }),
          eq(ministryInvitation.id, invitation.id),
          eq(ministryInvitation.status, 'pending'),
        ),
      )
      .returning();
    // The caller holds the row lock, so this only fires on a broken invariant.
    if (!row)
      throw new Error('Ministry invitation is no longer pending for resend');
    return this.hydrate({ row, tx });
  }

  async enqueueOutboxMessage(input: EnqueueOutboxMessageInput): Promise<void> {
    const { churchId, kind, payload, correlationId, scheduledFor, tx } = input;
    await getClient({ db: this.db, tx }).insert(outboxMessage).values({
      churchId,
      kind,
      payload,
      correlationId,
      scheduledFor,
      emailDeliveryMode: currentEmailDeliveryMode,
    });
  }

  private async hydrate({ row, tx }: HydrateMinistryInvitationInput) {
    // The invitation emails list the Roles in this order.
    const roleRows = await getClient({ db: this.db, tx })
      .select({ roleId: ministryInvitationRole.roleId })
      .from(ministryInvitationRole)
      .innerJoin(role, eq(role.id, ministryInvitationRole.roleId))
      .where(eq(ministryInvitationRole.ministryInvitationId, row.id))
      .orderBy(asc(sql`lower(${role.name})`), asc(role.id));
    return mapMinistryInvitation({
      row,
      roleIds: roleRows.map((r) => r.roleId as RoleId),
    });
  }
}
