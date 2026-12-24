import {
  church,
  invitation as churchInvitation,
  identityAudit,
  invitationVerificationCode,
  member,
  ministry,
  ministryInvitation,
  ministryMembership,
  organization,
  outboxInvitationSubject,
  outboxMessage,
  ownershipTransfer,
  securityLog,
  session,
  user,
  verification,
  volunteer,
} from '@church/db';
import { fromDate } from '@lunalabs/time';
import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNull,
  ne,
  not,
  or,
  sql,
} from 'drizzle-orm';
import { alias, union } from 'drizzle-orm/pg-core';
import { ChurchId } from '../../domain/branded-ids/church-id';
import type {
  AccountDeletionChurchesInput,
  AccountDeletionChurchName,
  AccountDeletionChurchNamesInput,
  AccountDeletionMinistryPart,
  AccountDeletionMinistryPartsInput,
  AccountDeletionRepository,
  AccountDeletionUserInput,
  AccountDeletionUserTxInput,
  DeletedAccount,
  DeleteWholeChurchInput,
  EraseCoreShareInput,
  OwnedChurch,
} from '../../domain/contracts/infrastructure/account-deletion.repository';
import { PLATFORM_OPERATOR_EMAIL } from '../../domain/platform-operator';
import {
  isChurchAdmin,
  isChurchOwner,
  leadsMinistry,
} from './access-conditions';
import type {
  AsIdInput,
  DrizzleAccountDeletionRepositoryInput,
  PersonIdsInput,
  StripDetailsInput,
} from './drizzle-account-deletion.repository.types';
import { getClient, nameOrder } from './helpers';
import { logName } from './log-name';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const otherMember = alias(member, 'other_member');
const otherVolunteer = alias(volunteer, 'other_volunteer');
const successor = alias(volunteer, 'successor');
const otherMembership = alias(ministryMembership, 'other_membership');

/** A union's column, as text and named `id`, so the union can be ordered by it. */
function asId({ column }: AsIdInput) {
  return sql<string>`${column}::text`.as('id');
}

/** Account deletion's Core and Supporting Modules' share, by their marks (spec #1545, section 2). */
export class DrizzleAccountDeletionRepository
  implements AccountDeletionRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleAccountDeletionRepositoryInput) {
    this.db = db;
  }

  async listChurches({
    userId,
    tx,
  }: AccountDeletionUserInput): Promise<ChurchId[]> {
    const db = getClient({ db: this.db, tx });
    const rows = await this.churchesOf({ db, userId }).orderBy(sql`id`);
    return rows.map((row) => ChurchId.from(row.id));
  }

  async listChurchesToLock({
    userId,
    tx,
  }: AccountDeletionUserTxInput): Promise<ChurchId[]> {
    const db = getClient({ db: this.db, tx });
    const rows = await this.churchesOf({ db, userId })
      .union(
        db
          .select({ id: asId({ column: churchInvitation.organizationId }) })
          .from(churchInvitation)
          .where(
            and(
              eq(churchInvitation.inviterId, userId),
              eq(churchInvitation.status, 'pending'),
            ),
          ),
      )
      .union(
        db
          .select({ id: asId({ column: ministryInvitation.churchId }) })
          .from(ministryInvitation)
          .where(
            and(
              eq(ministryInvitation.inviterId, userId),
              eq(ministryInvitation.status, 'pending'),
            ),
          ),
      )
      .orderBy(sql`id`);
    return rows.map((row) => ChurchId.from(row.id));
  }

  /** Every Church the person has a tie to, for the caller to order. */
  private churchesOf({ db, userId }: PersonIdsInput) {
    // list-order: both callers order the union by id
    return union(
      db
        .select({ id: asId({ column: member.organizationId }) })
        .from(member)
        .where(eq(member.userId, userId)),
      db
        .select({ id: asId({ column: volunteer.churchId }) })
        .from(volunteer)
        .where(eq(volunteer.userId, userId)),
      db
        .select({ id: asId({ column: churchInvitation.organizationId }) })
        .from(churchInvitation)
        .innerJoin(
          user,
          sql`lower(${churchInvitation.email}) = lower(${user.email})`,
        )
        .where(
          and(eq(user.id, userId), eq(churchInvitation.status, 'pending')),
        ),
      db
        .select({ id: asId({ column: ministryInvitation.churchId }) })
        .from(ministryInvitation)
        .where(
          and(
            eq(ministryInvitation.inviteeUserId, userId),
            eq(ministryInvitation.status, 'pending'),
          ),
        ),
    );
  }

  async listChurchNames({
    churchIds,
    tx,
  }: AccountDeletionChurchNamesInput): Promise<AccountDeletionChurchName[]> {
    if (churchIds.length === 0) return [];
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: organization.id,
        name: organization.name,
        timezone: church.timezone,
      })
      .from(organization)
      .innerJoin(church, eq(church.id, organization.id))
      .where(inArray(organization.id, churchIds))
      .orderBy(asc(organization.id));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      name: row.name,
      timezone: row.timezone,
    }));
  }

  async findAccount({
    userId,
    tx,
  }: AccountDeletionUserInput): Promise<DeletedAccount | undefined> {
    const [row] = await getClient({ db: this.db, tx })
      .select({ name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    return row;
  }

  async lockUser({ userId, tx }: AccountDeletionUserTxInput): Promise<boolean> {
    // FOR UPDATE, not NO KEY UPDATE: it waits out, and then blocks, every insert that points at the row.
    const [row] = await getClient({ db: this.db, tx })
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
      .for('update');
    return !!row;
  }

  async listOwnedChurches({
    userId,
    tx,
  }: AccountDeletionUserInput): Promise<OwnedChurch[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        churchId: member.organizationId,
        onlyMember: not(
          exists(
            this.db
              .select({ one: sql`1` })
              .from(otherMember)
              .where(
                and(
                  eq(otherMember.organizationId, member.organizationId),
                  ne(otherMember.userId, member.userId),
                ),
              ),
          ),
        ).mapWith(Boolean),
      })
      .from(member)
      .where(
        and(
          eq(member.userId, userId),
          isChurchOwner({
            userId: member.userId,
            churchId: member.organizationId,
          }),
        ),
      )
      .orderBy(asc(member.organizationId), asc(member.id));
    return rows.map((row) => ({
      churchId: ChurchId.from(row.churchId),
      onlyMember: row.onlyMember,
    }));
  }

  async isPlatformOperator({
    userId,
    tx,
  }: AccountDeletionUserInput): Promise<boolean> {
    const account = await this.findAccount({ userId, tx });
    return account?.email.toLowerCase() === PLATFORM_OPERATOR_EMAIL;
  }

  async listMinistryParts({
    userId,
    churchIds,
  }: AccountDeletionMinistryPartsInput): Promise<
    AccountDeletionMinistryPart[]
  > {
    if (churchIds.length === 0) return [];
    const rows = await this.db
      .select({
        churchId: ministry.churchId,
        name: ministry.name,
        led: leadsMinistry({
          userId: volunteer.userId,
          churchId: volunteer.churchId,
          ministryId: ministry.id,
        }),
        otherLeader: exists(
          this.db
            .select({ one: sql`1` })
            .from(otherVolunteer)
            .innerJoin(
              otherMembership,
              eq(otherMembership.volunteerId, otherVolunteer.id),
            )
            .where(
              and(
                eq(otherMembership.ministryId, ministry.id),
                ne(otherVolunteer.userId, userId),
                leadsMinistry({
                  userId: otherVolunteer.userId,
                  churchId: otherVolunteer.churchId,
                  ministryId: ministry.id,
                }),
              ),
            ),
        ).mapWith(Boolean),
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(volunteer.userId, userId),
          isNull(volunteer.leftAt),
          inArray(volunteer.churchId, churchIds),
          eq(ministryMembership.status, 'active'),
          isNull(ministry.deletedAt),
        ),
      )
      .orderBy(
        asc(ministry.churchId),
        nameOrder({ name: ministry.name }),
        asc(ministry.id),
        asc(ministryMembership.id),
      );
    return churchIds.map((churchId) => {
      const own = rows.filter((row) => row.churchId === churchId);
      return {
        churchId,
        endedMinistries: own.map((row) => row.name),
        leaderlessMinistries: own
          .filter((row) => row.led && !row.otherLeader)
          .map((row) => row.name),
      };
    });
  }

  async eraseCoreShare({ userId, at, tx }: EraseCoreShareInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const account = await this.findAccount({ userId, tx });
    if (!account) return;
    const personIds = await this.listPersonIds({ db, userId });
    const instant = fromDate({ date: at });

    // Sent to them: cancelled first, while the address still matches (section 5).
    const addressedToThem = sql`lower(${churchInvitation.email}) = lower(${account.email})`;
    await db
      .update(churchInvitation)
      .set({ status: 'canceled', canceledAt: at })
      .where(and(addressedToThem, eq(churchInvitation.status, 'pending')));
    const theirChurchInvitations = db
      .select({ id: churchInvitation.id })
      .from(churchInvitation)
      .where(addressedToThem);
    await db
      .update(ministryInvitation)
      .set({ status: 'canceled', canceledAt: at })
      .where(
        and(
          eq(ministryInvitation.status, 'pending'),
          or(
            eq(ministryInvitation.inviteeUserId, userId),
            inArray(
              ministryInvitation.churchInvitationId,
              theirChurchInvitations,
            ),
          ),
        ),
      );
    // A redeemed code's stored result holds the address.
    await db
      .update(invitationVerificationCode)
      .set({ redemptionOutcome: null })
      .where(
        inArray(
          invitationVerificationCode.churchInvitationId,
          theirChurchInvitations,
        ),
      );
    await db.update(churchInvitation).set({ email: '' }).where(addressedToThem);
    await db
      .update(ministryInvitation)
      .set({ inviteeUserId: null })
      .where(eq(ministryInvitation.inviteeUserId, userId));

    // Sent by them: they stay valid.
    await db
      .update(churchInvitation)
      .set({ inviterId: null })
      .where(eq(churchInvitation.inviterId, userId));
    await db
      .update(ministryInvitation)
      .set({ inviterId: null })
      .where(eq(ministryInvitation.inviterId, userId));

    // The logs keep the name for a year.
    await db
      .update(identityAudit)
      .set({
        actorId: null,
        actorName: logName({
          timestamp: identityAudit.timestamp,
          name: account.name,
          at: instant,
        }),
      })
      .where(eq(identityAudit.actorId, userId));
    await db
      .update(identityAudit)
      .set({
        subjectId: null,
        subjectName: logName({
          timestamp: identityAudit.timestamp,
          name: account.name,
          at: instant,
        }),
      })
      .where(eq(identityAudit.subjectId, userId));
    await this.stripDetails({ db, personIds });
    await db
      .update(securityLog)
      .set({
        actorId: null,
        actorName: logName({
          timestamp: securityLog.timestamp,
          name: account.name,
          at: instant,
        }),
      })
      .where(eq(securityLog.actorId, userId));

    await db
      .update(ownershipTransfer)
      .set({ requestedById: null })
      .where(eq(ownershipTransfer.requestedById, userId));
    await db
      .update(ownershipTransfer)
      .set({ receiverId: null })
      .where(eq(ownershipTransfer.receiverId, userId));

    // Password-reset rows hold the User ID and have no foreign key.
    await db.delete(verification).where(eq(verification.value, userId));
  }

  async eraseSupportingShare({
    userId,
    tx,
  }: AccountDeletionUserTxInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const account = await this.findAccount({ userId, tx });
    if (!account) return;
    const subject = outboxInvitationSubject(outboxMessage.payload);
    const theirChurchInvitations = db
      .select({ id: churchInvitation.id })
      .from(churchInvitation)
      .where(sql`lower(${churchInvitation.email}) = lower(${account.email})`);
    // Their Notifications go with the User row; these are the emails waiting or kept for them.
    // A chained invitation's email names its Ministry Invitation, linked to them only through
    // the Church Invitation.
    await db.delete(outboxMessage).where(
      or(
        sql`${outboxMessage.payload} -> 'to' ->> 'userId' = ${userId}`,
        inArray(subject, theirChurchInvitations),
        inArray(
          subject,
          db
            .select({ id: asId({ column: ministryInvitation.id }) })
            .from(ministryInvitation)
            .where(
              or(
                eq(ministryInvitation.inviteeUserId, userId),
                inArray(
                  ministryInvitation.churchInvitationId,
                  theirChurchInvitations,
                ),
              ),
            ),
        ),
      ),
    );
  }

  async listChurchesWithoutOwner({
    userId,
    churchIds,
    tx,
  }: AccountDeletionChurchesInput): Promise<ChurchId[]> {
    if (churchIds.length === 0) return [];
    const db = getClient({ db: this.db, tx });
    const held = (condition: typeof isChurchAdmin) =>
      exists(
        db
          .select({ one: sql`1` })
          .from(member)
          .where(
            and(
              eq(member.organizationId, church.id),
              ne(member.userId, userId),
              condition({
                userId: member.userId,
                churchId: member.organizationId,
              }),
            ),
          ),
      );
    const rows = await db
      .select({ id: church.id })
      .from(church)
      .where(
        and(
          inArray(church.id, churchIds),
          held(isChurchAdmin),
          not(held(isChurchOwner)),
        ),
      )
      .orderBy(asc(church.id));
    return rows.map((row) => ChurchId.from(row.id));
  }

  async deleteChurch({ churchId, tx }: DeleteWholeChurchInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    // A session names its active Church without a foreign key.
    await db
      .update(session)
      .set({ activeOrganizationId: null })
      .where(eq(session.activeOrganizationId, churchId));
    // A Volunteer Transfer into this Church left a profile elsewhere pointing at
    // one that goes with it (NO ACTION): that profile and its service stay, linked
    // to the next profile outside this Church, if any. Each pass moves every such
    // link one profile along its chain, which ends: a successor is always newer.
    let moved: number | null;
    do {
      ({ rowCount: moved } = await db
        .update(volunteer)
        .set({ successorVolunteerId: successor.successorVolunteerId })
        .from(successor)
        .where(
          and(
            eq(successor.id, volunteer.successorVolunteerId),
            ne(volunteer.churchId, churchId),
            eq(successor.churchId, churchId),
          ),
        ));
    } while (moved);
    // The organization, not the Church row: the Church row, the members and
    // the invitations all cascade from it.
    await db.delete(organization).where(eq(organization.id, churchId));
  }

  async deleteUser({ userId, tx }: AccountDeletionUserTxInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(user)
      .where(eq(user.id, userId));
  }

  /**
   * Every ID of theirs an audit's JSON can hold: Church and Ministry
   * memberships, Volunteer profiles. Read before the logs lose their subject,
   * so a membership already gone (an undone add) is found through its logs.
   */
  private async listPersonIds({
    db,
    userId,
  }: PersonIdsInput): Promise<string[]> {
    const rows = await union(
      db
        .select({ id: asId({ column: member.id }) })
        .from(member)
        .where(eq(member.userId, userId)),
      db
        .select({ id: asId({ column: volunteer.id }) })
        .from(volunteer)
        .where(eq(volunteer.userId, userId)),
      db
        .select({ id: asId({ column: ministryMembership.id }) })
        .from(ministryMembership)
        .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
        .where(eq(volunteer.userId, userId)),
      ...(['churchMembershipId', 'ministryMembershipId'] as const).map((key) =>
        // list-order: a branch of the union, which is ordered by id
        db
          .select({
            id: sql<string>`${identityAudit.details} ->> ${key}`.as('id'),
          })
          .from(identityAudit)
          .where(
            and(
              eq(identityAudit.subjectId, userId),
              sql`${identityAudit.details} ->> ${key} is not null`,
            ),
          ),
      ),
    ).orderBy(sql`id`);
    return rows.map((row) => row.id);
  }

  /**
   * Takes their IDs out of `identity_audit.details`: every top-level string
   * that is one, and the reopened checks that came from their membership.
   */
  private async stripDetails({ db, personIds }: StripDetailsInput) {
    if (personIds.length === 0) return;
    const ids = sql`array[${sql.join(
      personIds.map((id) => sql`${id}`),
      sql`, `,
    )}]::text[]`;
    await db.execute(sql`
      update ${identityAudit}
      set details = (
        select coalesce(jsonb_object_agg(entry.key, case
          when entry.key = 'reopenedAvailabilityChecks' and jsonb_typeof(entry.value) = 'array'
          then coalesce((
            select jsonb_agg(item) from jsonb_array_elements(entry.value) as item
            where not coalesce(item ->> 'fromMinistryMembershipId' = any(${ids}), false)
          ), '[]'::jsonb)
          else entry.value end), '{}'::jsonb)
        from jsonb_each(${identityAudit.details}) as entry
        where not (jsonb_typeof(entry.value) = 'string' and entry.value #>> '{}' = any(${ids}))
      )
      where ${identityAudit.details} is not null
        and jsonb_typeof(${identityAudit.details}) = 'object'
        and exists (
          select 1 from jsonb_each_text(${identityAudit.details}) as entry
          where entry.value = any(${ids})
            or (entry.key = 'reopenedAvailabilityChecks' and exists (
              select 1 from jsonb_array_elements(${identityAudit.details} -> 'reopenedAvailabilityChecks') as item
              where item ->> 'fromMinistryMembershipId' = any(${ids})
            ))
        )
    `);
  }
}
