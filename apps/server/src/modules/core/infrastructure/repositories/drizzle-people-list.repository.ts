import {
  member as churchMember,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  role,
  user,
  volunteer,
} from '@church/db';
import { fromDate, parseInstant } from '@lunalabs/time';
import {
  and,
  asc,
  count,
  eq,
  exists,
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
import type { PeopleListAccess } from '../../domain/permissions/core-access';
import {
  churchGrantsHeld,
  holdsChurchRole,
  isChurchAdmin,
  isChurchOwner,
  leaderSince,
  leadsMinistry,
} from './access-conditions';
import type {
  ActiveMembershipInput,
  DrizzlePeopleListRepositoryInput,
  MemberFilterInput,
  MinistriesOfInput,
  RowHoldsInput,
  VisibleMembershipInput,
  VisibleScopeInput,
} from './drizzle-people-list.repository.types';
import { getClient, searchMatches } from './helpers';
import { permissionFilter } from './permission-filter';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const NO_PEOPLE: PeopleListCounts = {
  total: 0,
  admins: 0,
  finance: 0,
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
    visibleTo,
    filters,
    cursor,
    limit,
  }: ListPeopleInput): Promise<PeopleListPage> {
    const client = getClient({ db: this.db });
    const ministries = await client
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
          visibleMinistries(visibleTo),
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
    const counts = await this.countVisible({ churchId, visibleTo });

    const position = cursor ? decodePeopleListCursor({ cursor }) : undefined;
    const name = sql`${user.name} COLLATE "C"`;
    const id = sql`${churchMember.id} COLLATE "C"`;
    const rows = await client
      .select({
        id: churchMember.id,
        userId: churchMember.userId,
        name: user.name,
        email: user.email,
        isAdmin: rowHolds({ churchId, role: 'admin' }),
        isOwner: rowHolds({ churchId, role: 'owner' }),
        isFinance: rowHolds({ churchId, role: 'finance' }),
      })
      .from(churchMember)
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          this.memberFilter({ churchId, visibleTo, filters }),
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
      visibleTo,
      userIds: page.map((row) => row.userId),
    });
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        isAdmin: row.isAdmin,
        isOwner: row.isOwner,
        isFinance: row.isFinance,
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

  /** Header totals of everybody the caller may see in one aggregate; the filters and cursor never apply. */
  private async countVisible({
    churchId,
    visibleTo,
  }: VisibleScopeInput): Promise<PeopleListCounts> {
    const countWhere = (condition: SQL) =>
      sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
    // list-order: aggregate counts: one row
    const [row] = await getClient({ db: this.db })
      .select({
        total: count(),
        admins: countWhere(rowHolds({ churchId, role: 'admin' })),
        finance: countWhere(rowHolds({ churchId, role: 'finance' })),
        leaders: countWhere(
          this.hasVisibleMembership({ churchId, visibleTo, level: 'leader' }),
        ),
        volunteers: countWhere(
          this.hasVisibleMembership({
            churchId,
            visibleTo,
            level: 'volunteer',
          }),
        ),
        withoutMinistry: countWhere(this.inNoMinistry({ churchId, visibleTo })),
      })
      .from(churchMember)
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          this.memberFilter({ churchId, visibleTo, filters: {} }),
        ),
      );
    return row ?? NO_PEOPLE;
  }

  async get({
    churchId,
    visibleTo,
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
        isOwner: isChurchOwner({ userId: churchMember.userId, churchId }),
        churchGrants: churchGrantsHeld({
          userId: churchMember.userId,
          churchId,
        }),
      })
      .from(churchMember)
      .innerJoin(user, eq(user.id, churchMember.userId))
      .where(
        and(
          eq(churchMember.organizationId, churchId),
          eq(churchMember.id, memberId),
          // Exactly the people the list shows.
          this.memberFilter({ churchId, visibleTo, filters: {} }),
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
        ledSince: rowLeaderSince,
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
          activeMembership({ churchId }),
          visibleMinistries(visibleTo),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));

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
      ({ leads, ledSince, ...card }) => ({
        ...card,
        ministryAccessLevel: leads ? 'leader' : 'volunteer',
        leaderSince: leads && ledSince ? fromDate({ date: ledSince }) : null,
        roles: roleRows
          .filter((r) => r.membershipId === card.membershipId)
          .map((r) => ({ id: r.id, name: r.name, archived: !!r.archivedAt })),
      }),
    );

    // The person's active Ministries anywhere in the Church, not just the visible cards.
    // list-order: a set of ids for the exclusion below; order unused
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
          visibleMinistries(visibleTo),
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

    return {
      id: row.id,
      userId: UserId.from(row.userId),
      name: row.name,
      email: row.email,
      ministries,
      addableMinistries,
      volunteersInAnotherChurch: Boolean(elsewhere),
      churchAccess: {
        accessLevel: row.isAdmin ? 'admin' : 'member',
        isOwner: row.isOwner,
        isSelf: row.userId === callerId,
        churchRoles: row.churchGrants.map(({ role: held, since }) => ({
          role: held,
          since: since ? parseInstant({ value: since }) : null,
        })),
      },
    };
  }

  /**
   * Search, Ministry, Access and Without Ministry combine, always inside the
   * people the caller may see: those in a Ministry they see, and those in none
   * when the gatekeeper allows it.
   */
  private memberFilter({
    churchId,
    visibleTo,
    filters,
  }: MemberFilterInput): SQL | undefined {
    const { search, access } = filters;
    const withoutMinistry = filters.ministryId === NO_MINISTRY_FILTER;
    const ministryId = withoutMinistry ? undefined : filters.ministryId;
    // Leader/volunteer match one visible membership together with the Ministry; the rest are Church-wide.
    const level =
      access === 'leader' || access === 'volunteer' ? access : undefined;
    const churchWide = access && !level ? access : undefined;
    const inNoMinistry = this.inNoMinistry({ churchId, visibleTo });
    const visible =
      level || ministryId
        ? this.hasVisibleMembership({ churchId, visibleTo, ministryId, level })
        : or(this.hasVisibleMembership({ churchId, visibleTo }), inNoMinistry);
    return and(
      search
        ? or(
            searchMatches({ column: user.name, search }),
            searchMatches({ column: user.email, search }),
          )
        : undefined,
      churchWide ? rowHolds({ churchId, role: churchWide }) : undefined,
      visible,
      // The same predicate as `counts.withoutMinistry`; with a leader/volunteer filter it matches nobody.
      withoutMinistry ? inNoMinistry : undefined,
    );
  }

  /**
   * The member is in no active Ministry, for a caller the gatekeeper lets see
   * such people; `false` for anyone else. It never negates the filter: a negated
   * condition shows more, not less.
   */
  private inNoMinistry({ churchId, visibleTo }: VisibleScopeInput): SQL {
    const { access, permission } = visibleTo;
    const record = { churchId, ministryId: null };
    if (!access.can({ permission, record })) return sql`false`;
    return notExists(
      getClient({ db: this.db })
        .select({ one: sql`1` })
        .from(ministryMembership)
        .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
        .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
        .where(
          and(
            eq(volunteer.userId, churchMember.userId),
            activeMembership({ churchId }),
          ),
        ),
    );
  }

  private hasVisibleMembership({
    churchId,
    visibleTo,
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
            activeMembership({ churchId }),
            visibleMinistries(visibleTo),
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
    visibleTo,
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
          activeMembership({ churchId }),
          visibleMinistries(visibleTo),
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

/**
 * The Church Member of the row holds this Church-wide Access Role. The Church
 * is the id, not the row's column, so the grant's Church and role index serves.
 */
const rowHolds = ({ churchId, role }: RowHoldsInput) =>
  holdsChurchRole({ userId: churchMember.userId, churchId, roles: [role] });

/** The Church Member of the row is an admin of their Church: its Owner or an Admin. */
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

/** When the Volunteer of the row was made leader there. */
const rowLeaderSince = leaderSince({
  userId: volunteer.userId,
  churchId: ministryMembership.churchId,
  ministryId: ministryMembership.ministryId,
});

/** Another membership of the card's Ministry, for the only-leader check. */
const otherLeader = alias(ministryMembership, 'other_leader');
const otherLeaderVolunteer = alias(volunteer, 'other_leader_volunteer');

/** Rows that are an active Ministry Membership of a current Volunteer in a live Ministry of the Church. */
function activeMembership({
  churchId,
}: ActiveMembershipInput): SQL | undefined {
  return and(
    eq(volunteer.churchId, churchId),
    isNull(volunteer.leftAt),
    eq(ministryMembership.churchId, churchId),
    eq(ministryMembership.status, 'active'),
    isNull(ministryMembership.leftAt),
    eq(ministry.churchId, churchId),
    isNull(ministry.deletedAt),
  );
}

/** The Ministries the caller may see people of, on `ministry`. */
const visibleMinistries = (visibleTo: PeopleListAccess) =>
  permissionFilter({
    ...visibleTo,
    table: ministry,
    columns: { churchId: 'churchId', ministryId: 'id' },
  });
