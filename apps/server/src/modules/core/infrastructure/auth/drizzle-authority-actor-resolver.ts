import {
  member,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  volunteer,
} from '@church/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
  AuthorityActor,
  ChurchMembershipFact,
  MinistryMembershipFact,
} from '../../domain/authority/types';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { RoleId } from '../../domain/branded-ids/role-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type {
  AuthorityActorRepository,
  MembershipFacts,
  ResolveAuthorityActorInput,
} from '../../domain/contracts/infrastructure/authority-actor.repository';
import {
  isChurchAdmin,
  leadsMinistry,
} from '../repositories/access-conditions';
import { getClient, withActiveVolunteer } from '../repositories/helpers';
import type {
  ChurchScopedLookupInput,
  DrizzleAuthorityActorResolverInput,
  MembershipRoleRow,
  ResolveMembershipFactsInput,
} from './drizzle-authority-actor-resolver.types';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** Collect junction-table rows into a `membershipId -> row` lookup. */
function groupByMembership<TRow extends { membershipId: string }>(
  rows: TRow[],
): Map<string, TRow[]> {
  const grouped = new Map<string, TRow[]>();
  for (const row of rows) {
    const existing = grouped.get(row.membershipId);
    if (existing) {
      existing.push(row);
      continue;
    }
    grouped.set(row.membershipId, [row]);
  }
  return grouped;
}

/**
 * Resolves the AuthorityActor AuthorityService evaluates against: Church
 * Membership reads Better Auth's `member` table directly; the caller's own
 * Volunteer profile and Ministry Memberships read scheduling domain tables. Supersedes
 * `DrizzleSchedulingRbacResolver` for callers migrated onto AuthorityService.
 */
export class DrizzleAuthorityActorResolver implements AuthorityActorRepository {
  constructor({ db }: DrizzleAuthorityActorResolverInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async resolveActor(
    input: ResolveAuthorityActorInput,
  ): Promise<AuthorityActor> {
    const { userId, activeChurchId, tx } = input;
    const db = getClient({ db: this.db, tx });

    const [churchMembership, volunteerId] = await Promise.all([
      this.findChurchMembership({ db, churchId: activeChurchId, userId }),
      this.findOwnVolunteerId({ db, churchId: activeChurchId, userId }),
    ]);

    if (!volunteerId) {
      return {
        userId,
        volunteerId: null,
        activeChurchId,
        churchMembership,
        ministryMemberships: [],
      };
    }

    const { ministryMemberships } = await this.resolveMembershipFacts({
      db,
      churchId: activeChurchId,
      userId,
      volunteerId,
    });

    return {
      userId,
      volunteerId,
      activeChurchId,
      churchMembership,
      ministryMemberships,
    };
  }

  private async findChurchMembership(
    input: ChurchScopedLookupInput,
  ): Promise<ChurchMembershipFact | null> {
    const { db, churchId, userId } = input;
    const [row] = await db
      .select({ isAdmin: isChurchAdmin({ userId, churchId }) })
      .from(member)
      .where(
        and(eq(member.organizationId, churchId), eq(member.userId, userId)),
      )
      .limit(1);
    return row
      ? { churchId, accessLevel: row.isAdmin ? 'admin' : 'member' }
      : null;
  }

  private async findOwnVolunteerId(
    input: ChurchScopedLookupInput,
  ): Promise<VolunteerId | null> {
    const { db, churchId, userId } = input;
    const [row] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(volunteer.churchId, churchId),
          withActiveVolunteer(volunteer),
        ),
      )
      .limit(1);
    return row ? (row.id as VolunteerId) : null;
  }

  /**
   * One volunteer's active Ministry Memberships across the whole Church, each
   * with its qualified Roles — the inverse scope of
   * `DrizzleVolunteerRepository.listMinistryMemberships`, which lists every
   * volunteer within one ministry.
   */
  private async resolveMembershipFacts(
    input: ResolveMembershipFactsInput,
  ): Promise<MembershipFacts> {
    const { db, churchId, userId, volunteerId } = input;
    const rows = await db
      .select({
        id: ministryMembership.id,
        ministryId: ministryMembership.ministryId,
        ministryName: ministry.name,
        leads: leadsMinistry({
          userId,
          churchId,
          ministryId: ministryMembership.ministryId,
        }),
      })
      .from(ministryMembership)
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(ministryMembership.volunteerId, volunteerId),
          eq(ministryMembership.churchId, churchId),
          eq(ministryMembership.status, 'active'),
        ),
      )
      // Ministry name order: the caller capabilities list led Ministries as read.
      .orderBy(
        asc(sql`lower(${ministry.name})`),
        asc(ministry.id),
        asc(ministryMembership.id),
      );

    if (rows.length === 0) {
      return { ministryMemberships: [] };
    }

    const membershipIds = rows.map((row) => row.id);
    const roleRows = await db
      .select({
        membershipId: ministryMembershipRole.ministryMembershipId,
        roleId: ministryMembershipRole.roleId,
      })
      .from(ministryMembershipRole)
      .where(
        inArray(ministryMembershipRole.ministryMembershipId, membershipIds),
      )
      // No caller shows an order: natural key, then id.
      .orderBy(
        asc(ministryMembershipRole.ministryMembershipId),
        asc(ministryMembershipRole.roleId),
        asc(ministryMembershipRole.id),
      );

    const rolesByMembership = groupByMembership<MembershipRoleRow>(roleRows);

    const ministryMemberships: MinistryMembershipFact[] = rows.map((row) => ({
      churchId,
      ministryId: row.ministryId as MinistryId,
      ministryName: row.ministryName,
      // An archived Ministry keeps its Members' historical reads but grants no leadership.
      accessLevel: row.leads ? 'leader' : 'volunteer',
      qualifiedRoleIds: (rolesByMembership.get(row.id) ?? []).map(
        (roleRow) => roleRow.roleId as RoleId,
      ),
    }));

    return { ministryMemberships };
  }
}
