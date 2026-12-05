import {
  member as churchMember,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  role,
  user,
  volunteer,
} from '@church/db';
import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type {
  ListMinistryMembersInput,
  MinistryMembersRepository,
} from '../../domain/contracts/infrastructure/ministry-members.repository';
import type {
  MinistryMembersCounts,
  MinistryMembersPage,
} from '../../domain/entities/ministry-member';
import type { PersonDetailRole } from '../../domain/entities/people-list-item';
import {
  decodeMinistryMembersCursor,
  encodeMinistryMembersCursor,
} from '../../domain/ministry-members-cursor';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  ActiveMembershipInput,
  DrizzleMinistryMembersRepositoryInput,
  RolesOfInput,
} from './drizzle-ministry-members.repository.types';
import { containsPattern, getClient } from './helpers';

const NO_MEMBERS: MinistryMembersCounts = {
  total: 0,
  leaders: 0,
  volunteers: 0,
};

export class DrizzleMinistryMembersRepository
  implements MinistryMembersRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMinistryMembersRepositoryInput) {
    this.db = db;
  }

  async list({
    churchId,
    ministryId,
    callerId,
    filters,
    cursor,
    limit,
  }: ListMinistryMembersInput): Promise<MinistryMembersPage | undefined> {
    const client = getClient({ db: this.db });
    const [live] = await client
      .select({ id: ministry.id })
      .from(ministry)
      .where(
        and(
          eq(ministry.id, ministryId),
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
        ),
      )
      .limit(1);
    if (!live) return undefined;

    const active = activeMembership({ churchId, ministryId });
    const counts = await this.countMinistry({ churchId, ministryId });

    const { search, level, roleId } = filters;
    const position = cursor
      ? decodeMinistryMembersCursor({ cursor })
      : undefined;
    const name = sql`${user.name} COLLATE "C"`;
    const id = sql`${churchMember.id} COLLATE "C"`;
    const rows = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        membershipId: ministryMembership.id,
        ministryAccessLevel: ministryMembership.ministryAccessLevel,
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(
        churchMember,
        and(
          eq(churchMember.userId, volunteer.userId),
          eq(churchMember.organizationId, churchId),
        ),
      )
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          ...active,
          search
            ? or(
                ilike(user.name, containsPattern({ value: search })),
                ilike(user.email, containsPattern({ value: search })),
              )
            : undefined,
          level ? eq(ministryMembership.ministryAccessLevel, level) : undefined,
          roleId
            ? exists(
                client
                  .select({ one: sql`1` })
                  .from(ministryMembershipRole)
                  .where(
                    and(
                      eq(
                        ministryMembershipRole.ministryMembershipId,
                        ministryMembership.id,
                      ),
                      eq(ministryMembershipRole.roleId, roleId),
                    ),
                  ),
              )
            : undefined,
          position &&
            or(
              sql`${name} > ${position.name}`,
              and(sql`${name} = ${position.name}`, sql`${id} > ${position.id}`),
            ),
        ),
      )
      .orderBy(name, id)
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const roles = await this.rolesOf({
      membershipIds: page.map((row) => row.membershipId),
    });
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        isSelf: row.userId === callerId,
        ministryAccessLevel: row.ministryAccessLevel,
        roles: roles.get(row.membershipId) ?? [],
      })),
      nextCursor:
        rows.length > limit && last
          ? encodeMinistryMembersCursor({ name: last.name, id: last.id })
          : undefined,
      counts,
    };
  }

  /** Header totals for the whole Ministry in one aggregate; the filters and cursor never apply. */
  private async countMinistry({
    churchId,
    ministryId,
  }: ActiveMembershipInput): Promise<MinistryMembersCounts> {
    const countLevel = (value: 'leader' | 'volunteer') =>
      sql<number>`count(*) filter (where ${eq(ministryMembership.ministryAccessLevel, value)})`.mapWith(
        Number,
      );
    // list-order: aggregate counts: one row
    const [row] = await getClient({ db: this.db })
      .select({
        total: count(),
        leaders: countLevel('leader'),
        volunteers: countLevel('volunteer'),
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(
        churchMember,
        and(
          eq(churchMember.userId, volunteer.userId),
          eq(churchMember.organizationId, churchId),
        ),
      )
      .where(and(...activeMembership({ churchId, ministryId })));
    return row ?? NO_MEMBERS;
  }

  /** Each page membership's Roles, by membership id, ordered by name then id. */
  private async rolesOf({
    membershipIds,
  }: RolesOfInput): Promise<Map<string, PersonDetailRole[]>> {
    const byMembership = new Map<string, PersonDetailRole[]>();
    if (membershipIds.length === 0) return byMembership;
    const rows = await getClient({ db: this.db })
      .select({
        membershipId: ministryMembershipRole.ministryMembershipId,
        id: role.id,
        name: role.name,
        archivedAt: role.archivedAt,
      })
      .from(ministryMembershipRole)
      .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
      .where(
        inArray(ministryMembershipRole.ministryMembershipId, membershipIds),
      )
      .orderBy(asc(role.name), asc(role.id));
    for (const { membershipId, archivedAt, ...rest } of rows) {
      byMembership.set(membershipId, [
        ...(byMembership.get(membershipId) ?? []),
        { ...rest, archived: !!archivedAt },
      ]);
    }
    return byMembership;
  }
}

/** An active Ministry Membership of a current Volunteer of the Church in this Ministry. */
function activeMembership({
  churchId,
  ministryId,
}: ActiveMembershipInput): SQL[] {
  return [
    eq(ministryMembership.ministryId, ministryId),
    eq(ministryMembership.churchId, churchId),
    eq(ministryMembership.status, 'active'),
    isNull(ministryMembership.leftAt),
    eq(volunteer.churchId, churchId),
    isNull(volunteer.leftAt),
  ];
}
