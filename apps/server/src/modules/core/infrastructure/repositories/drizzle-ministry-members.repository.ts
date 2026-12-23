import {
  member as churchMember,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  role,
  sector,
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
  ne,
  not,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { UserId } from '../../domain/branded-ids/user-id';
import type {
  ListMinistryCandidatesInput,
  ListMinistryMembersInput,
  MinistryMembersRepository,
  StoredMinistryCandidatesPage,
  SummarizeMinistryInput,
} from '../../domain/contracts/infrastructure/ministry-members.repository';
import type {
  MinistryMembersCounts,
  MinistryMembersPage,
  MinistrySummaryCounts,
} from '../../domain/entities/ministry-member';
import type { PersonDetailRole } from '../../domain/entities/people-list-item';
import {
  decodeMinistryPersonCursor,
  encodeMinistryPersonCursor,
} from '../../domain/ministry-person-cursor';
import { leadsMinistry } from './access-conditions';
import type {
  ActiveMembershipInput,
  AfterPositionInput,
  CandidateConditionsInput,
  DrizzleMinistryMembersRepositoryInput,
  NamePage,
  NamePageInput,
  NamePageRow,
  NameSearchInput,
  RolesOfInput,
} from './drizzle-ministry-members.repository.types';
import { containsPattern, getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

// Both lists page by (name, member id), compared byte-wise.
const NAME_KEY = sql`${user.name} COLLATE "C"`;
const ID_KEY = sql`${churchMember.id} COLLATE "C"`;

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

  async summarize({
    churchId,
    ministryId,
  }: SummarizeMinistryInput): Promise<MinistrySummaryCounts | undefined> {
    if (!(await this.isLive({ churchId, ministryId }))) return undefined;
    const client = getClient({ db: this.db });
    const servable = exists(
      client
        .select({ one: sql`1` })
        .from(ministryMembershipRole)
        .innerJoin(
          ministryMembership,
          eq(
            ministryMembership.id,
            ministryMembershipRole.ministryMembershipId,
          ),
        )
        .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
        .innerJoin(
          churchMember,
          and(
            eq(churchMember.userId, volunteer.userId),
            eq(churchMember.organizationId, churchId),
          ),
        )
        .where(
          and(
            eq(ministryMembershipRole.roleId, role.id),
            ...activeMembership({ churchId, ministryId }),
          ),
        ),
    );
    // list-order: aggregate counts: one row each
    const [members, [roles], [sectors]] = await Promise.all([
      this.countMinistry({ churchId, ministryId }),
      client
        .select({
          total: count(),
          withoutMembers:
            sql<number>`count(*) filter (where not ${servable})`.mapWith(
              Number,
            ),
        })
        .from(role)
        .where(
          and(
            eq(role.ministryId, ministryId),
            eq(role.churchId, churchId),
            isNull(role.archivedAt),
          ),
        ),
      client
        .select({ total: count() })
        .from(sector)
        .where(
          and(
            eq(sector.ministryId, ministryId),
            eq(sector.churchId, churchId),
            isNull(sector.archivedAt),
          ),
        ),
    ]);
    return {
      leaders: members.leaders,
      volunteers: members.volunteers,
      sectors: sectors?.total ?? 0,
      roles: roles?.total ?? 0,
      rolesWithoutMembers: roles?.withoutMembers ?? 0,
    };
  }

  async list({
    churchId,
    ministryId,
    callerId,
    filters,
    cursor,
    limit,
  }: ListMinistryMembersInput): Promise<MinistryMembersPage | undefined> {
    if (!(await this.isLive({ churchId, ministryId }))) return undefined;
    const client = getClient({ db: this.db });

    const active = activeMembership({ churchId, ministryId });
    const counts = await this.countMinistry({ churchId, ministryId });

    const { search, level, roleId } = filters;
    // list-order: ends in ID_KEY, the member id (byte-wise, as the keyset compares)
    const rows = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        membershipId: ministryMembership.id,
        leads: rowLeads,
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
          nameSearch({ search }),
          level === 'leader' ? rowLeads : undefined,
          level === 'volunteer' ? not(rowLeads) : undefined,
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
          afterPosition({ scope: 'members', cursor }),
        ),
      )
      .orderBy(NAME_KEY, ID_KEY)
      .limit(limit + 1);

    const { page, nextCursor } = namePage({ scope: 'members', rows, limit });
    const roles = await this.rolesOf({
      membershipIds: page.map((row) => row.membershipId),
    });
    return {
      items: page.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        isSelf: row.userId === callerId,
        ministryAccessLevel: row.leads ? 'leader' : 'volunteer',
        roles: roles.get(row.membershipId) ?? [],
      })),
      nextCursor,
      counts,
    };
  }

  async listCandidates({
    churchId,
    ministryId,
    callerId,
    search,
    cursor,
    limit,
  }: ListMinistryCandidatesInput): Promise<
    StoredMinistryCandidatesPage | undefined
  > {
    if (!(await this.isLive({ churchId, ministryId }))) return undefined;
    const client = getClient({ db: this.db });
    const candidate = this.candidateConditions({ churchId, ministryId });
    // list-order: ends in ID_KEY, the member id (byte-wise, as the keyset compares)
    const rows = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        photoKey: user.image,
        volunteersInAnotherChurch: exists(
          client
            .select({ one: sql`1` })
            .from(volunteer)
            .where(
              and(
                eq(volunteer.userId, churchMember.userId),
                ne(volunteer.churchId, churchId),
                isNull(volunteer.leftAt),
              ),
            ),
        ).mapWith(Boolean),
      })
      .from(churchMember)
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          ...candidate,
          nameSearch({ search }),
          afterPosition({ scope: 'candidates', cursor }),
        ),
      )
      .orderBy(NAME_KEY, ID_KEY)
      .limit(limit + 1);
    const [any] = await client
      .select({ id: churchMember.id })
      .from(churchMember)
      .where(and(...candidate))
      .limit(1);

    const { page, nextCursor } = namePage({
      scope: 'candidates',
      rows,
      limit,
    });
    return {
      items: page.map(({ userId, ...row }) => ({
        ...row,
        userId: userId as UserId,
        isSelf: userId === callerId,
      })),
      nextCursor,
      hasCandidates: !!any,
    };
  }

  private async isLive({
    churchId,
    ministryId,
  }: ActiveMembershipInput): Promise<boolean> {
    const [live] = await getClient({ db: this.db })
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
    return !!live;
  }

  /** A Church Member of the Church with no active Ministry Membership in the Ministry. */
  private candidateConditions({
    churchId,
    ministryId,
  }: CandidateConditionsInput): SQL[] {
    const client = getClient({ db: this.db });
    return [
      eq(churchMember.organizationId, churchId),
      not(
        exists(
          client
            .select({ one: sql`1` })
            .from(ministryMembership)
            .innerJoin(
              volunteer,
              eq(volunteer.id, ministryMembership.volunteerId),
            )
            .where(
              and(
                eq(volunteer.userId, churchMember.userId),
                ...activeMembership({ churchId, ministryId }),
              ),
            ),
        ),
      ),
    ];
  }

  /** Header totals for the whole Ministry in one aggregate; the filters and cursor never apply. */
  private async countMinistry({
    churchId,
    ministryId,
  }: ActiveMembershipInput): Promise<MinistryMembersCounts> {
    const countWhere = (condition: SQL) =>
      sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
    // list-order: aggregate counts: one row
    const [row] = await getClient({ db: this.db })
      .select({
        total: count(),
        leaders: countWhere(rowLeads),
        volunteers: countWhere(not(rowLeads)),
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

/** The Volunteer of the row leads the Ministry of its membership. */
const rowLeads = leadsMinistry({
  userId: volunteer.userId,
  churchId: ministryMembership.churchId,
  ministryId: ministryMembership.ministryId,
});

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

/** Name or email containing the search, case ignored. */
function nameSearch({ search }: NameSearchInput): SQL | undefined {
  if (!search) return undefined;
  const pattern = containsPattern({ value: search });
  return or(ilike(user.name, pattern), ilike(user.email, pattern));
}

/** Rows after the cursor's (name, member id) position in the list. */
function afterPosition({ scope, cursor }: AfterPositionInput): SQL | undefined {
  const position = cursor
    ? decodeMinistryPersonCursor({ scope, cursor })
    : undefined;
  if (!position) return undefined;
  return or(
    sql`${NAME_KEY} > ${position.name}`,
    and(sql`${NAME_KEY} = ${position.name}`, sql`${ID_KEY} > ${position.id}`),
  );
}

/** The page out of `limit + 1` rows, and the cursor after it when more remain. */
function namePage<T extends NamePageRow>({
  scope,
  rows,
  limit,
}: NamePageInput<T>): NamePage<T> {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    rows.length > limit && last
      ? encodeMinistryPersonCursor({ scope, name: last.name, id: last.id })
      : undefined;
  return { page, nextCursor };
}
