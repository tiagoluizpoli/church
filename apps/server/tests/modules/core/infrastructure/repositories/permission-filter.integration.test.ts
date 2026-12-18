import {
  accessGrant,
  ministry,
  ministryInvitation,
  ministryMembership,
  ministryParticipation,
  user,
  volunteer,
} from '@church/db';
import { RulesAccess } from '@lunalabs/permissions';
import { fromDate, today } from '@lunalabs/time';
import { and, asc, count, eq, exists, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type {
  ChurchHeldRole,
  ChurchPermissionQuestion,
  ChurchRecords,
} from '@/main/di/permission-catalog.types';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type { AuthorityActor } from '@/modules/core/domain/authority/types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type {
  AskedAccess,
  AskedCatalog,
} from '@/modules/core/domain/permissions/permission-question';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { permissionFilter } from '@/modules/core/infrastructure/repositories/permission-filter';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildMinistryInvitation,
} from '@/seeds/builders/ministry';
import { buildMinistryParticipation } from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { createDevelopmentReseedPhases } from '@/seeds/development/phases';
import type { DevelopmentRecipeResult } from '@/seeds/recipes/development';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { countStatementsOf } from '@/tests/test-support/statement-count';

const LIST_PERMISSIONS = [
  'core:ministries.view',
  'core:people.view',
  'core:invitations.view',
  'scheduling:schedules.view',
] as const;
type ListPermission = (typeof LIST_PERMISSIONS)[number];

type Access = AskedAccess<ChurchPermissionQuestion>;

const own = { churchId: 'churchId', ministryId: 'ministryId' } as const;

interface FilterInput {
  access: Access;
  permission: ListPermission;
}

/** Every table of the spec's column map, and one whose Ministry may be NULL. */
const TABLES = {
  ministry: {
    table: ministry,
    scope: { churchId: ministry.churchId, ministryId: ministry.id },
    filter: (input: FilterInput) =>
      permissionFilter({
        ...input,
        table: ministry,
        columns: { churchId: 'churchId', ministryId: 'id' },
      }),
  },
  ministryInvitation: {
    table: ministryInvitation,
    scope: {
      churchId: ministryInvitation.churchId,
      ministryId: ministryInvitation.ministryId,
    },
    filter: (input: FilterInput) =>
      permissionFilter({ ...input, table: ministryInvitation, columns: own }),
  },
  ministryParticipation: {
    table: ministryParticipation,
    scope: {
      churchId: ministryParticipation.churchId,
      ministryId: ministryParticipation.ministryId,
    },
    filter: (input: FilterInput) =>
      permissionFilter({
        ...input,
        table: ministryParticipation,
        columns: own,
      }),
  },
  ministryMembership: {
    table: ministryMembership,
    scope: {
      churchId: ministryMembership.churchId,
      ministryId: ministryMembership.ministryId,
    },
    filter: (input: FilterInput) =>
      permissionFilter({ ...input, table: ministryMembership, columns: own }),
  },
  accessGrant: {
    table: accessGrant,
    scope: {
      churchId: accessGrant.churchId,
      ministryId: accessGrant.ministryId,
    },
    filter: (input: FilterInput) =>
      permissionFilter({ ...input, table: accessGrant, columns: own }),
  },
} as const;
type TableName = keyof typeof TABLES;
const TABLE_NAMES = Object.keys(TABLES) as TableName[];

interface StoredRow {
  id: string;
  churchId: string;
  ministryId: string | null;
}

const ELSEWHERE_LEADER = 'filter-elsewhere-leader';
const ARCHIVED = '33333333-3333-4333-8333-33333333aaa1';
const FAR_FUTURE = new Date('2100-01-01T00:00:00Z');

let seeded: DevelopmentRecipeResult;
let stored: Record<TableName, StoredRow[]>;
let foreignMinistryId: string;

const catalog: AskedCatalog<ChurchPermissionQuestion> = permissionCatalog;
const resolver = new DrizzleAuthorityActorResolver({ db });
const resolveActor = (userId: string, churchId: string) =>
  resolver.resolveActor({
    userId: UserId.from(userId),
    activeChurchId: ChurchId.from(churchId),
  });
const accessOf = (actor: AuthorityActor): Access =>
  catalog.accessFor({
    heldRoles: AuthorityService.heldRoles({ actor }),
  });
const rulesOf = (actor: AuthorityActor) =>
  permissionCatalog
    .accessFor({
      heldRoles: AuthorityService.heldRoles({ actor }) as ChurchHeldRole[],
    })
    .toRules({ scopeId: actor.activeChurchId });
const recordOf = ({ churchId, ministryId }: StoredRow) => ({
  churchId: ChurchId.from(churchId),
  ministryId: ministryId === null ? null : MinistryId.from(ministryId),
});
const userIdOf = async (email: string) => {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  if (!row) throw new Error(`no ${email} in the seed`);
  return row.id;
};
const personaAccess = async (email: string, churchId: string) =>
  accessOf(await resolveActor(await userIdOf(email), churchId));

/**
 * Beside the seed: a leader of several Ministries, one of them archived, with a
 * grant and a membership over another Church's Ministry too, which the database
 * allows; and an invitation and a participation in each awkward Ministry.
 */
async function addAwkwardRows() {
  const churchId = seeded.church.id;
  await buildUser({
    db,
    id: ELSEWHERE_LEADER,
    name: 'Awkward Leader',
    email: 'awkward@filter.test',
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: ELSEWHERE_LEADER,
    accessLevel: 'member',
  });
  const profile = await buildVolunteer({
    db,
    id: crypto.randomUUID(),
    churchId,
    userId: ELSEWHERE_LEADER,
  });
  const active = await db
    .select({ id: ministry.id })
    .from(ministry)
    .where(and(eq(ministry.churchId, churchId), isNull(ministry.deletedAt)))
    .orderBy(asc(ministry.name), asc(ministry.id))
    .limit(2);
  await buildMinistry({ db, churchId, id: ARCHIVED, name: 'Archived choir' });
  const [foreign] = await db
    .select({ id: ministry.id })
    .from(ministry)
    .where(eq(ministry.churchId, seeded.secondChurch.id))
    .orderBy(asc(ministry.id))
    .limit(1);
  foreignMinistryId = foreign?.id ?? '';
  const ledIds = new Set([...active.map(({ id }) => id), ARCHIVED]);
  for (const ministryId of [...ledIds, foreignMinistryId]) {
    await buildMinistryMembership({
      db,
      churchId,
      volunteerId: profile.id,
      ministryId,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
  }
  const [anyEvent] = await db
    .select({ id: ministryParticipation.eventId })
    .from(ministryParticipation)
    .where(eq(ministryParticipation.churchId, churchId))
    .limit(1);
  for (const ministryId of [ARCHIVED, foreignMinistryId]) {
    await buildMinistryInvitation({
      db,
      churchId,
      ministryId,
      inviteeUserId: ELSEWHERE_LEADER,
      inviterId: ELSEWHERE_LEADER,
      expiresAt: FAR_FUTURE,
    });
    await buildMinistryParticipation({
      db,
      churchId,
      ministryId,
      eventId: anyEvent?.id ?? '',
      state: 'preparing',
      eventTimeBlockIds: [],
    });
  }
  await db
    .update(ministry)
    .set({ deletedAt: new Date() })
    .where(eq(ministry.id, ARCHIVED));
}

const readAll = async (name: TableName): Promise<StoredRow[]> => {
  const { table, scope } = TABLES[name];
  return db
    .select({ id: table.id, ...scope })
    .from(table)
    .orderBy(asc(table.id));
};

const idsOf = async ({
  name,
  ...input
}: FilterInput & { name: TableName }): Promise<string[]> => {
  const { table, filter } = TABLES[name];
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(filter(input))
    .orderBy(asc(table.id));
  return rows.map(({ id }) => id);
};

/** The rows the gatekeeper allows when it is asked about each one alone. */
const allowedOneByOne = ({
  actor,
  permission,
  name,
}: {
  actor: AuthorityActor;
  permission: ListPermission;
  name: TableName;
}): string[] =>
  stored[name]
    .filter(
      (row) =>
        AuthorityService.decide<ChurchPermissionQuestion>({
          catalog,
          actor,
          question: { permission, record: recordOf(row) },
        }).allowed,
    )
    .map(({ id }) => id);

beforeAll(async () => {
  await truncateAll();
  const phases = createDevelopmentReseedPhases({
    pool: db.$client,
    anchor: today({
      instant: fromDate({ date: new Date() }),
      timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
    }),
    objectStorage: new InMemoryObjectStorage(),
  });
  seeded = await phases.load();
  await addAwkwardRows();
  stored = {
    ministry: await readAll('ministry'),
    ministryInvitation: await readAll('ministryInvitation'),
    ministryParticipation: await readAll('ministryParticipation'),
    ministryMembership: await readAll('ministryMembership'),
    accessGrant: await readAll('accessGrant'),
  };
}, 120_000);

describe('the filter returns exactly the rows the single check allows', () => {
  const HOLDS_NOTHING = ['vitoria.ribeiro@igreja-colheita.test'];
  const kindOf = (actor: AuthorityActor): string => {
    const { churchMembership, ministryMemberships } = actor;
    const roles = churchMembership?.accessRoles ?? [];
    const led = ministryMemberships.filter((m) => m.accessLevel === 'leader');
    if (roles.includes('owner')) return 'owner';
    if (roles.includes('admin')) return 'admin';
    if (led.length > 1) return 'leader of several';
    if (led.length === 1) return 'leader of one';
    return churchMembership ? 'holds nothing' : 'of another Church';
  };

  it('for everybody who holds a grant and some who do not, in both Churches', async () => {
    const granted = await db
      .selectDistinct({ userId: accessGrant.userId })
      .from(accessGrant)
      .orderBy(asc(accessGrant.userId));
    const plain = await Promise.all(HOLDS_NOTHING.map(userIdOf));
    const callers = new Set([...granted.map(({ userId }) => userId), ...plain]);
    const seen = new Map<string, { asked: number; yes: number }>();

    for (const userId of callers) {
      for (const churchId of [seeded.church.id, seeded.secondChurch.id]) {
        const actor = await resolveActor(userId, churchId);
        const access = accessOf(actor);
        const browser = new RulesAccess<Pick<ChurchRecords, ListPermission>>({
          rules: JSON.parse(JSON.stringify(rulesOf(actor))),
          scopeId: churchId,
        });
        const kind = kindOf(actor);
        const { asked, yes } = seen.get(kind) ?? { asked: 0, yes: 0 };
        const count = { asked, yes };
        seen.set(kind, count);
        for (const permission of LIST_PERMISSIONS) {
          for (const name of TABLE_NAMES) {
            const allowed = allowedOneByOne({ actor, permission, name });
            const listed = await idsOf({ access, permission, name });
            expect(listed, `${userId} ${permission} ${name}`).toEqual(allowed);
            const inBrowser = stored[name].filter((row) =>
              browser.can({ permission, record: recordOf(row) }),
            );
            expect(
              inBrowser.map(({ id }) => id),
              `${userId} ${permission} ${name}, in the browser`,
            ).toEqual(allowed);
            count.asked += stored[name].length;
            count.yes += allowed.length;
          }
        }
      }
    }
    expect([...seen.keys()].sort()).toEqual([
      'admin',
      'holds nothing',
      'leader of one',
      'leader of several',
      'of another Church',
      'owner',
    ]);
    // Equal answers prove nothing when they are all "no", or all "yes".
    for (const [kind, { asked, yes }] of seen) {
      const holds = !['holds nothing', 'of another Church'].includes(kind);
      expect(yes > 0, kind).toBe(holds);
      expect(yes, kind).toBeLessThan(asked);
    }
  });

  it('an archived Ministry and one of another Church give a leader nothing', async () => {
    const actor = await resolveActor(ELSEWHERE_LEADER, seeded.church.id);
    const access = accessOf(actor);
    const permission = 'scheduling:schedules.view';
    const led = actor.ministryMemberships
      .filter(({ accessLevel }) => accessLevel === 'leader')
      .map(({ ministryId }) => ministryId);

    expect(led).toHaveLength(2);
    expect(led).not.toContain(ARCHIVED);
    expect(led).not.toContain(foreignMinistryId);
    expect(await idsOf({ access, permission, name: 'ministry' })).toEqual(
      [...led].sort(),
    );
    // An admin of the Church sees the archived one, and nobody else's.
    const admin = await personaAccess(
      'silvia.tavares@igreja-semente.test',
      seeded.church.id,
    );
    const all = await idsOf({ access: admin, permission, name: 'ministry' });
    expect(all).toContain(ARCHIVED);
    expect(all).not.toContain(foreignMinistryId);
  });
});

// Every outer select here reads ONE table: there drizzle drops the table names of
// columns that sit directly in a select-list fragment.
describe('where somebody else holds the access, the caller gets nothing', () => {
  const permission = 'core:people.view';
  const ask = async (access: Access) => {
    const ministries = TABLES.ministry.filter({ access, permission });
    const memberships = TABLES.ministryMembership.filter({
      access,
      permission,
    });
    const where = await db
      .select({ id: ministry.id })
      .from(ministry)
      .where(ministries)
      .orderBy(asc(ministry.id));
    const list = await db
      .select({ id: ministry.id, isVisible: ministries })
      .from(ministry)
      .orderBy(asc(ministry.id));
    const people = await db
      .select({
        id: volunteer.id,
        isVisible: exists(
          db
            .select({ one: sql`1` })
            .from(ministryMembership)
            .where(
              and(
                eq(ministryMembership.volunteerId, volunteer.id),
                memberships,
              ),
            ),
        ).mapWith(Boolean),
      })
      .from(volunteer)
      .orderBy(asc(volunteer.id));
    const [counts] = await db
      .select({
        total: count(),
        visible: sql<number>`count(*) filter (where ${ministries})`.mapWith(
          Number,
        ),
      })
      .from(ministry);
    const shown = alias(ministry, 'shown_ministry');
    const aliased = await db
      .select({ id: shown.id })
      .from(shown)
      .where(
        permissionFilter({
          access,
          permission,
          table: shown,
          columns: { churchId: 'churchId', ministryId: 'id' },
        }),
      )
      .orderBy(asc(shown.id));
    return {
      where: where.map(({ id }) => id),
      selectList: list.filter((row) => row.isVisible).map(({ id }) => id),
      people: people.filter((row) => row.isVisible).length,
      hiddenPeople: people.filter((row) => !row.isVisible).length,
      count: counts?.visible,
      total: counts?.total,
      aliased: aliased.map(({ id }) => id),
    };
  };

  it('in the where, the select list, an exists there and a count', async () => {
    const churchId = seeded.church.id;
    const holder = await ask(
      await personaAccess('natalia.viana@igreja-semente.test', churchId),
    );
    const caller = await ask(
      await personaAccess('vitoria.ribeiro@igreja-colheita.test', churchId),
    );
    const otherAdmin = await ask(
      await personaAccess('priscila.almeida@igreja-colheita.test', churchId),
    );
    const total = stored.ministry.length;
    const everybody = holder.people + holder.hiddenPeople;

    expect(holder.where).toHaveLength(1);
    expect(holder).toMatchObject({
      selectList: holder.where,
      aliased: holder.where,
      count: 1,
      total,
    });
    expect(holder.people).toBeGreaterThan(0);
    expect(holder.hiddenPeople).toBeGreaterThan(0);
    const nothing = {
      where: [],
      selectList: [],
      people: 0,
      hiddenPeople: everybody,
      count: 0,
      total,
      aliased: [],
    };
    expect(caller).toEqual(nothing);
    expect(otherAdmin).toEqual(nothing);
  });
});

describe('a condition it cannot write', () => {
  it('names the permission, and no query is sent', async () => {
    const access: Access = {
      can: () => true,
      requireAnywhere: () => undefined,
      conditionsFor: () => [{}],
    };
    const list = () =>
      idsOf({ access, permission: 'core:invitations.view', name: 'ministry' });

    const { result, statements } = await countStatementsOf({
      work: () => list().catch((error: unknown) => error),
    });

    expect(result).toEqual(
      new Error(
        "core:invitations.view can't filter a list: a condition names no field",
      ),
    );
    expect(statements).toBe(0);
  });
});
