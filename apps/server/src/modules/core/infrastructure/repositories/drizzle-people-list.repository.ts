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
  ne,
  not,
  notExists,
  notInArray,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { UserId } from '../../domain/branded-ids/user-id';
import type {
  GetPersonInput,
  ListPeopleInput,
  PeopleListRepository,
} from '../../domain/contracts/infrastructure/people-list.repository';
import type {
  PeopleListCounts,
  PeopleListMinistry,
  PeopleListPage,
  PersonDetailMinistry,
  PersonDetailRecord,
} from '../../domain/entities/people-list-item';
import { NO_MINISTRY_FILTER } from '../../domain/entities/people-list-item';
import { PeopleMinistryNotFoundError } from '../../domain/errors/people-ministry-not-found';
import {
  decodePeopleListCursor,
  encodePeopleListCursor,
} from '../../domain/people-list-cursor';
import { isChurchAdmin, leadsMinistry } from './access-conditions';
import type {
  DrizzlePeopleListRepositoryInput,
  MemberFilterInput,
  MinistriesOfInput,
  VisibleMembershipInput,
  VisibleScopeInput,
} from './drizzle-people-list.repository.types';
import { containsPattern, getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const NO_PEOPLE: PeopleListCounts = {
  total: 0,
  admins: 0,
  leaders: 0,
  volunteers: 0,
  withoutMinistry: 0,
};

export class DrizzlePeopleListRepository implements PeopleListRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzlePeopleListRepositoryInput) {
    this.db = db;
  }

  async list({
    churchId,
    scope,
    filters,
    cursor,
    limit,
  }: ListPeopleInput): Promise<PeopleListPage> {
    const client = getClient({ db: this.db });
    const isAdmin = scope.kind === 'church';
    const ministries = await client
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
          isAdmin ? undefined : inArray(ministry.id, scope.ministryIds),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    const options = { ministries };
    // One answer for missing, archived, foreign and unled Ministries.
    if (
      filters.ministryId &&
      filters.ministryId !== NO_MINISTRY_FILTER &&
      !ministries.some(({ id }) => id === filters.ministryId)
    ) {
      throw new PeopleMinistryNotFoundError();
    }
    if (!isAdmin && ministries.length === 0) {
      return { items: [], options, counts: NO_PEOPLE };
    }
    const counts = await this.countScope({ churchId, scope });

    const position = cursor ? decodePeopleListCursor({ cursor }) : undefined;
    const name = sql`${user.name} COLLATE "C"`;
    const id = sql`${churchMember.id} COLLATE "C"`;
    const rows = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        isAdmin: rowIsAdmin,
      })
      .from(churchMember)
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          this.memberFilter({ churchId, scope, filters }),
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
    const badges = await this.ministriesOf({
      churchId,
      scope,
      userIds: page.map((row) => row.userId),
    });
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        isAdmin: row.isAdmin,
        ministries: badges.get(row.userId) ?? [],
      })),
      nextCursor:
        rows.length > limit && last
          ? encodePeopleListCursor({ name: last.name, id: last.id })
          : undefined,
      options,
      counts,
    };
  }

  /** Header totals for the whole scope in one aggregate; the filters and cursor never apply. */
  private async countScope({
    churchId,
    scope,
  }: VisibleScopeInput): Promise<PeopleListCounts> {
    const countWhere = (condition: SQL) =>
      sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
    // list-order: aggregate counts: one row
    const [row] = await getClient({ db: this.db })
      .select({
        total: count(),
        admins: countWhere(rowIsAdmin),
        leaders: countWhere(
          this.hasVisibleMembership({ churchId, scope, level: 'leader' }),
        ),
        volunteers: countWhere(
          this.hasVisibleMembership({ churchId, scope, level: 'volunteer' }),
        ),
        withoutMinistry: countWhere(
          not(this.hasVisibleMembership({ churchId, scope })),
        ),
      })
      .from(churchMember)
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          this.memberFilter({ churchId, scope, filters: {} }),
        ),
      );
    return row ?? NO_PEOPLE;
  }

  async get({
    churchId,
    scope,
    memberId,
    callerId,
  }: GetPersonInput): Promise<PersonDetailRecord | undefined> {
    const client = getClient({ db: this.db });
    const [row] = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        isAdmin: rowIsAdmin,
      })
      .from(churchMember)
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          eq(churchMember.id, memberId),
        ),
      )
      .limit(1);
    if (!row) return undefined;

    const cards = await client
      .select({
        membershipId: ministryMembership.id,
        ministryId: ministry.id,
        ministryName: ministry.name,
        leads: rowLeads,
        isLastLeader: sql<boolean>`${and(
          rowLeads,
          notExists(
            client
              .select({ one: sql`1` })
              .from(otherLeader)
              .innerJoin(
                otherLeaderVolunteer,
                eq(otherLeaderVolunteer.id, otherLeader.volunteerId),
              )
              .where(
                and(
                  eq(otherLeader.ministryId, ministryMembership.ministryId),
                  ne(otherLeader.id, ministryMembership.id),
                  leadsMinistry({
                    userId: otherLeaderVolunteer.userId,
                    churchId: otherLeader.churchId,
                    ministryId: otherLeader.ministryId,
                  }),
                  eq(otherLeader.status, 'active'),
                  isNull(otherLeader.leftAt),
                  isNull(otherLeaderVolunteer.leftAt),
                ),
              ),
          ),
        )}`.mapWith(Boolean),
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          eq(volunteer.userId, row.userId),
          ...activeMembershipVisible({ churchId, scope }),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    // A leader's reach is the Ministries they lead: no card, no member.
    if (scope.kind === 'ministries' && cards.length === 0) return undefined;

    const roleRows =
      cards.length === 0
        ? []
        : await client
            .select({
              membershipId: ministryMembershipRole.ministryMembershipId,
              id: role.id,
              name: role.name,
              archivedAt: role.archivedAt,
            })
            .from(ministryMembershipRole)
            .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
            .where(
              inArray(
                ministryMembershipRole.ministryMembershipId,
                cards.map((card) => card.membershipId),
              ),
            )
            .orderBy(asc(role.name), asc(role.id));
    const ministries: PersonDetailMinistry[] = cards.map(
      ({ leads, ...card }) => ({
        ...card,
        ministryAccessLevel: leads ? 'leader' : 'volunteer',
        roles: roleRows
          .filter((r) => r.membershipId === card.membershipId)
          .map((r) => ({ id: r.id, name: r.name, archived: !!r.archivedAt })),
      }),
    );

    // The person's active Ministries anywhere in the Church, not just the visible cards.
    const held = client
      .select({ id: ministryMembership.ministryId })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(
        and(
          eq(volunteer.userId, row.userId),
          eq(volunteer.churchId, churchId),
          isNull(volunteer.leftAt),
          eq(ministryMembership.status, 'active'),
          isNull(ministryMembership.leftAt),
        ),
      );
    const addableMinistries = await client
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
          notInArray(ministry.id, held),
          ...(scope.kind === 'ministries'
            ? [inArray(ministry.id, scope.ministryIds)]
            : []),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    // list-order: existence check, one row at most; order unused
    const [elsewhere] = await client
      .select({ one: sql`1` })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, row.userId),
          ne(volunteer.churchId, churchId),
          isNull(volunteer.leftAt),
        ),
      )
      .limit(1);

    const detail = {
      id: row.id,
      userId: UserId.from(row.userId),
      name: row.name,
      email: row.email,
      ministries,
      addableMinistries,
      volunteersInAnotherChurch: Boolean(elsewhere),
    };
    if (scope.kind !== 'church') return detail;
    const { isAdmin } = row;
    const admins = isAdmin
      ? // list-order: counts up to two admins to spot the last one; order unused
        await client
          .select({ id: churchMember.id })
          .from(churchMember)
          .where(and(eq(churchMember.organizationId, churchId), rowIsAdmin))
          .limit(2)
      : [];
    return {
      ...detail,
      churchAccess: {
        accessLevel: isAdmin ? 'admin' : 'member',
        isLastAdmin: admins.length === 1,
        isSelf: row.userId === callerId,
      },
    };
  }

  /** Search, Ministry, Access and Without Ministry combine; a leader's scope is always applied. */
  private memberFilter({
    churchId,
    scope,
    filters,
  }: MemberFilterInput): SQL | undefined {
    const { search, access } = filters;
    const withoutMinistry = filters.ministryId === NO_MINISTRY_FILTER;
    const ministryId = withoutMinistry ? undefined : filters.ministryId;
    // Leader/volunteer match one visible membership together with the Ministry; Admin is Church-wide.
    const level = access === 'admin' ? undefined : access;
    const membership =
      level || scope.kind === 'ministries' || ministryId
        ? this.hasVisibleMembership({ churchId, scope, ministryId, level })
        : undefined;
    return and(
      search
        ? or(
            ilike(user.name, containsPattern({ value: search })),
            ilike(user.email, containsPattern({ value: search })),
          )
        : undefined,
      access === 'admin' ? rowIsAdmin : undefined,
      membership,
      // The same predicate as `counts.withoutMinistry`; with a leader/volunteer filter it matches nobody.
      withoutMinistry
        ? not(this.hasVisibleMembership({ churchId, scope }))
        : undefined,
    );
  }

  private hasVisibleMembership({
    churchId,
    scope,
    ministryId,
    level,
  }: VisibleMembershipInput): SQL {
    return exists(
      getClient({ db: this.db })
        .select({ one: sql`1` })
        .from(ministryMembership)
        .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
        .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
        .where(
          and(
            eq(volunteer.userId, churchMember.userId),
            ...activeMembershipVisible({ churchId, scope }),
            ministryId ? eq(ministry.id, ministryId) : undefined,
            level === 'leader' ? rowLeads : undefined,
            level === 'volunteer' ? not(rowLeads) : undefined,
          ),
        ),
    );
  }

  /** The visible Ministries of each page member, by User id. */
  private async ministriesOf({
    churchId,
    scope,
    userIds,
  }: MinistriesOfInput): Promise<Map<string, PeopleListMinistry[]>> {
    const byUser = new Map<string, PeopleListMinistry[]>();
    if (userIds.length === 0) return byUser;
    const rows = await getClient({ db: this.db })
      .select({
        userId: volunteer.userId,
        id: ministry.id,
        name: ministry.name,
        leads: rowLeads,
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
      .where(
        and(
          inArray(volunteer.userId, userIds),
          ...activeMembershipVisible({ churchId, scope }),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    for (const { userId, leads, ...ministryOfRow } of rows) {
      const badge: PeopleListMinistry = {
        ...ministryOfRow,
        ministryAccessLevel: leads ? 'leader' : 'volunteer',
      };
      byUser.set(userId, [...(byUser.get(userId) ?? []), badge]);
    }
    return byUser;
  }
}

/** The Church Member of the row is an admin of their Church. */
const rowIsAdmin = isChurchAdmin({
  userId: churchMember.userId,
  churchId: churchMember.organizationId,
});

/** The Volunteer of the row leads the Ministry of its membership. */
const rowLeads = leadsMinistry({
  userId: volunteer.userId,
  churchId: ministryMembership.churchId,
  ministryId: ministryMembership.ministryId,
});

/** Another membership of the card's Ministry, for the only-leader check. */
const otherLeader = alias(ministryMembership, 'other_leader');
const otherLeaderVolunteer = alias(volunteer, 'other_leader_volunteer');

/** Rows that are an active Ministry Membership of a current Volunteer in a live Ministry of the Church, within the scope. */
function activeMembershipVisible({
  churchId,
  scope,
}: VisibleScopeInput): SQL[] {
  return [
    eq(volunteer.churchId, churchId),
    isNull(volunteer.leftAt),
    eq(ministryMembership.churchId, churchId),
    eq(ministryMembership.status, 'active'),
    isNull(ministryMembership.leftAt),
    eq(ministry.churchId, churchId),
    isNull(ministry.deletedAt),
    ...(scope.kind === 'ministries'
      ? [inArray(ministry.id, scope.ministryIds)]
      : []),
  ];
}
