import {
  accessGrant,
  member,
  ministry,
  ministryMembership,
  volunteer,
} from '@church/db';
import { and, count, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  churchRolesHeld,
  isChurchAdmin,
  isChurchOwner,
  isMinistryLeaderForInformationOnly,
  leadsMinistry,
} from '@/modules/core/infrastructure/repositories/access-conditions';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';

const db = schedulingTestDb;

/** Holds neither; everybody else below holds something. */
const CALLER = 'caller';
const HOLDER = 'holder';
const ELSEWHERE = 'elsewhere';
const PEOPLE = [CALLER, HOLDER, ELSEWHERE];

const CHURCH = '11111111-1111-4111-8111-111111111111';
const OTHER_CHURCH = '22222222-2222-4222-8222-222222222222';
const KIDS = '33333333-3333-4333-8333-333333333331';
const MUSIC = '33333333-3333-4333-8333-333333333332';
const OTHER_KIDS = '33333333-3333-4333-8333-333333333333';

async function serve({
  userId,
  churchId,
  ministryId,
  level,
}: {
  userId: string;
  churchId: string;
  ministryId: string;
  level: 'leader' | 'volunteer';
}) {
  const profile = await buildVolunteer({
    db,
    id: crypto.randomUUID(),
    churchId,
    userId,
  });
  await buildMinistryMembership({
    db,
    churchId,
    volunteerId: profile.id,
    ministryId,
    ministryAccessLevel: level,
    roleIds: [],
  });
}

/**
 * Two Churches. The holder is the first one's Owner and leads its Kids; the
 * caller is a plain member who volunteers in Kids; the third person is Owner
 * and Kids leader of the other Church, and a plain member of the first.
 */
async function seed() {
  for (const id of PEOPLE) {
    await buildUser({ db, id, name: id, email: `${id}@test.com` });
  }
  for (const [id, slug] of [
    [CHURCH, 'first-parish'],
    [OTHER_CHURCH, 'second-parish'],
  ] as const) {
    await buildChurch({ db, id, name: slug, slug, timezone: 'UTC' });
  }
  for (const [churchId, userId, accessLevel] of [
    [CHURCH, CALLER, 'member'],
    [CHURCH, HOLDER, 'admin'],
    [CHURCH, ELSEWHERE, 'member'],
    [OTHER_CHURCH, ELSEWHERE, 'admin'],
  ] as const) {
    await buildChurchMembership({ db, churchId, userId, accessLevel });
  }
  for (const [churchId, id, name] of [
    [CHURCH, KIDS, 'Kids'],
    [CHURCH, MUSIC, 'Music'],
    [OTHER_CHURCH, OTHER_KIDS, 'Kids'],
  ] as const) {
    await buildMinistry({ db, churchId, id, name });
  }
  await serve({
    userId: HOLDER,
    churchId: CHURCH,
    ministryId: KIDS,
    level: 'leader',
  });
  await serve({
    userId: CALLER,
    churchId: CHURCH,
    ministryId: KIDS,
    level: 'volunteer',
  });
  await serve({
    userId: ELSEWHERE,
    churchId: OTHER_CHURCH,
    ministryId: OTHER_KIDS,
    level: 'leader',
  });
}

beforeEach(async () => {
  await resetSchedulingPhase3Db();
  await seed();
});

// Every select here reads ONE table: there drizzle drops the table names from
// columns in a raw select-list fragment, which would make everyone a holder.
describe('is Church admin, where somebody else is the admin', () => {
  it('counts an Admin as it counts the Owner', async () => {
    await buildChurchMembership({
      db,
      churchId: CHURCH,
      userId: ELSEWHERE,
      accessLevel: 'admin',
    });
    const rows = await db
      .select({ userId: member.userId })
      .from(member)
      .where(
        and(
          eq(member.organizationId, CHURCH),
          isChurchAdmin({
            userId: member.userId,
            churchId: member.organizationId,
          }),
        ),
      )
      .orderBy(member.userId);
    expect(rows.map(({ userId }) => userId)).toEqual([ELSEWHERE, HOLDER]);
  });

  it('answers each row for its own person, in the select list', async () => {
    const rows = await db
      .select({
        userId: member.userId,
        isAdmin: isChurchAdmin({
          userId: member.userId,
          churchId: member.organizationId,
        }),
      })
      .from(member)
      .where(eq(member.organizationId, CHURCH))
      .orderBy(member.userId);
    expect(rows).toEqual([
      { userId: CALLER, isAdmin: false },
      { userId: ELSEWHERE, isAdmin: false },
      { userId: HOLDER, isAdmin: true },
    ]);
  });

  it('answers for a named person and Church', async () => {
    const asked = async (userId: string) => {
      const [row] = await db
        .select({ isAdmin: isChurchAdmin({ userId, churchId: CHURCH }) })
        .from(member)
        .limit(1);
      return row?.isAdmin;
    };
    expect(await asked(CALLER)).toBe(false);
    expect(await asked(ELSEWHERE)).toBe(false);
    expect(await asked(HOLDER)).toBe(true);
  });

  it('keeps only the admin, in the where and in a count filter', async () => {
    const condition = isChurchAdmin({
      userId: member.userId,
      churchId: member.organizationId,
    });
    const rows = await db
      .select({ userId: member.userId })
      .from(member)
      .where(condition)
      .orderBy(member.userId);
    expect(rows.map(({ userId }) => userId)).toEqual([ELSEWHERE, HOLDER]);
    const [counts] = await db
      .select({
        total: count(),
        admins: sql<number>`count(*) filter (where ${condition})`.mapWith(
          Number,
        ),
      })
      .from(member);
    expect(counts).toEqual({ total: 4, admins: 2 });
  });
});

describe('is Church Owner, where somebody else is the Owner', () => {
  it('answers each row for its own person, in the select list', async () => {
    const rows = await db
      .select({
        userId: member.userId,
        isOwner: isChurchOwner({
          userId: member.userId,
          churchId: member.organizationId,
        }),
      })
      .from(member)
      .where(eq(member.organizationId, CHURCH))
      .orderBy(member.userId);
    expect(rows).toEqual([
      { userId: CALLER, isOwner: false },
      { userId: ELSEWHERE, isOwner: false },
      { userId: HOLDER, isOwner: true },
    ]);
  });
});

describe('the Church-wide roles held, where somebody else holds them', () => {
  it('lists each row its own, in the select list', async () => {
    await db.insert(accessGrant).values([
      { churchId: CHURCH, userId: HOLDER, role: 'finance' },
      { churchId: CHURCH, userId: ELSEWHERE, role: 'admin' },
    ]);
    const rows = await db
      .select({
        userId: member.userId,
        roles: churchRolesHeld({
          userId: member.userId,
          churchId: member.organizationId,
        }),
      })
      .from(member)
      .where(eq(member.organizationId, CHURCH))
      .orderBy(member.userId);
    expect(rows).toEqual([
      { userId: CALLER, roles: [] },
      { userId: ELSEWHERE, roles: ['admin'] },
      { userId: HOLDER, roles: ['finance', 'owner'] },
    ]);
  });
});

describe('a Church-wide grant that counts for nothing', () => {
  /** What the conditions say of a person in the first Church, from a table they are not in. */
  const asked = async (userId: string) => {
    const person = { userId, churchId: CHURCH };
    const [row] = await db
      .select({
        isAdmin: isChurchAdmin(person),
        isOwner: isChurchOwner(person),
        roles: churchRolesHeld(person),
      })
      .from(ministry)
      .limit(1);
    return row;
  };
  const NOTHING = { isAdmin: false, isOwner: false, roles: [] };
  const OWNER = { isAdmin: true, isOwner: true, roles: ['owner'] };

  it('has no Church Membership behind it, until there is one again', async () => {
    expect(await asked(HOLDER)).toEqual(OWNER);
    await db
      .delete(member)
      .where(and(eq(member.organizationId, CHURCH), eq(member.userId, HOLDER)));
    expect(await asked(HOLDER)).toEqual(NOTHING);

    // No path of the app removes a Church Membership today. One that does must
    // remove the grants with it: a leftover one counts again on the way back.
    await db
      .insert(member)
      .values({ id: 'back', organizationId: CHURCH, userId: HOLDER });
    expect(await asked(HOLDER)).toEqual(OWNER);
  });

  // The caller's table is `member` too: an inner table of the same name would
  // compare the column with itself and find anybody's membership.
  it('has no membership of its own, asked from the rows of other members', async () => {
    await db
      .insert(accessGrant)
      .values({ churchId: OTHER_CHURCH, userId: CALLER, role: 'admin' });
    const rows = await db
      .select({
        userId: member.userId,
        isAdmin: isChurchAdmin({
          userId: member.userId,
          churchId: OTHER_CHURCH,
        }),
      })
      .from(member)
      .where(eq(member.organizationId, CHURCH))
      .orderBy(member.userId);
    expect(rows).toEqual([
      { userId: CALLER, isAdmin: false },
      { userId: ELSEWHERE, isAdmin: true },
      { userId: HOLDER, isAdmin: false },
    ]);
  });

  it('is of another Church', async () => {
    expect(await asked(ELSEWHERE)).toEqual(NOTHING);
  });

  it('names a Ministry', async () => {
    await db.insert(accessGrant).values({
      churchId: CHURCH,
      userId: CALLER,
      ministryId: KIDS,
      role: 'admin',
    });
    expect(await asked(CALLER)).toEqual(NOTHING);
  });

  it('is of a role that does not manage the Church', async () => {
    await db
      .insert(accessGrant)
      .values({ churchId: CHURCH, userId: CALLER, role: 'finance' });
    expect(await asked(CALLER)).toEqual({ ...NOTHING, roles: ['finance'] });
  });
});

const CONDITIONS = [
  ['leads this Ministry', leadsMinistry],
  [
    'leads this Ministry, for information only',
    isMinistryLeaderForInformationOnly,
  ],
] as const;

describe.each(CONDITIONS)('%s, where somebody else leads it', (_, leads) => {
  it('answers each Ministry for its own leader, in the select list', async () => {
    const asked = async (userId: string) => {
      const rows = await db
        .select({
          name: ministry.name,
          leads: leads({
            userId,
            churchId: ministry.churchId,
            ministryId: ministry.id,
          }),
        })
        .from(ministry)
        .where(eq(ministry.churchId, CHURCH))
        .orderBy(ministry.name);
      return rows.map((row) => row.leads);
    };
    expect(await asked(CALLER)).toEqual([false, false]);
    expect(await asked(ELSEWHERE)).toEqual([false, false]);
    expect(await asked(HOLDER)).toEqual([true, false]);
  });

  it('answers each row for its own person, in the select list', async () => {
    const rows = await db
      .select({
        userId: volunteer.userId,
        leads: leads({
          userId: volunteer.userId,
          churchId: volunteer.churchId,
          ministryId: KIDS,
        }),
      })
      .from(volunteer)
      .orderBy(volunteer.userId);
    expect(rows).toEqual([
      { userId: CALLER, leads: false },
      { userId: ELSEWHERE, leads: false },
      { userId: HOLDER, leads: true },
    ]);
  });

  it('answers a membership of somebody who does not lead', async () => {
    const asked = async (userId: string) => {
      const rows = await db
        .select({
          leads: leads({
            userId,
            churchId: ministryMembership.churchId,
            ministryId: ministryMembership.ministryId,
          }),
        })
        .from(ministryMembership)
        .where(eq(ministryMembership.ministryId, KIDS));
      return rows.map((row) => row.leads);
    };
    expect(await asked(CALLER)).toEqual([false, false]);
    expect(await asked(HOLDER)).toEqual([true, true]);
  });

  it('keeps only the led Ministry, in the where and in a count filter', async () => {
    const condition = (userId: string) =>
      leads({
        userId,
        churchId: ministry.churchId,
        ministryId: ministry.id,
      });
    const led = async (userId: string) => {
      const rows = await db
        .select({ id: ministry.id })
        .from(ministry)
        .where(condition(userId))
        .orderBy(ministry.id);
      const [counts] = await db
        .select({
          led: sql<number>`count(*) filter (where ${condition(userId)})`.mapWith(
            Number,
          ),
        })
        .from(ministry);
      return { ids: rows.map(({ id }) => id), count: counts?.led };
    };
    expect(await led(CALLER)).toEqual({ ids: [], count: 0 });
    expect(await led(HOLDER)).toEqual({ ids: [KIDS], count: 1 });
    expect(await led(ELSEWHERE)).toEqual({ ids: [OTHER_KIDS], count: 1 });
  });
});

describe('a Ministry Leader grant that counts for nothing', () => {
  const callerLeads = async ({
    leads,
    ministryId,
  }: {
    leads: typeof leadsMinistry;
    ministryId: string;
  }) => {
    const [row] = await db
      .select({
        leads: leads({ userId: CALLER, churchId: CHURCH, ministryId }),
      })
      .from(ministry)
      .limit(1);
    return row?.leads;
  };
  const grant = (values: { ministryId: string; role?: string }) =>
    db.insert(accessGrant).values({
      churchId: CHURCH,
      userId: CALLER,
      role: 'ministry-leader',
      ...values,
    });

  it.each(
    CONDITIONS,
  )('%s: no membership of that Ministry', async (_, leads) => {
    await grant({ ministryId: MUSIC });
    expect(await callerLeads({ leads, ministryId: MUSIC })).toBe(false);
    // Nor of the one they do volunteer in.
    expect(await callerLeads({ leads, ministryId: KIDS })).toBe(false);
  });

  it.each(CONDITIONS)('%s: another role', async (_, leads) => {
    await grant({ ministryId: KIDS, role: 'admin' });
    expect(await callerLeads({ leads, ministryId: KIDS })).toBe(false);
    await grant({ ministryId: KIDS });
    expect(await callerLeads({ leads, ministryId: KIDS })).toBe(true);
  });

  // The database allows both rows; only reading refuses them.
  it.each(
    CONDITIONS,
  )('%s: a Ministry of another Church, whoever it is asked for', async (_, leads) => {
    await grant({ ministryId: OTHER_KIDS });
    const [profile] = await db
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(eq(volunteer.userId, CALLER));
    await db.insert(ministryMembership).values({
      churchId: CHURCH,
      volunteerId: profile?.id ?? '',
      ministryId: OTHER_KIDS,
    });
    expect(await callerLeads({ leads, ministryId: OTHER_KIDS })).toBe(false);
    const rows = await db
      .select({
        name: ministry.churchId,
        leads: leads({
          userId: CALLER,
          churchId: ministry.churchId,
          ministryId: ministry.id,
        }),
      })
      .from(ministry)
      .where(eq(ministry.id, OTHER_KIDS));
    expect(rows).toEqual([{ name: OTHER_CHURCH, leads: false }]);
  });

  it.each(CONDITIONS)('%s: given in another Church', async (_, leads) => {
    await db.insert(accessGrant).values({
      churchId: OTHER_CHURCH,
      userId: CALLER,
      ministryId: KIDS,
      role: 'ministry-leader',
    });
    expect(await callerLeads({ leads, ministryId: KIDS })).toBe(false);
  });
});

describe('a leadership that counts for nothing', () => {
  const holderLeads = async (condition: typeof leadsMinistry) => {
    const [row] = await db
      .select({
        leads: condition({
          userId: HOLDER,
          churchId: CHURCH,
          ministryId: KIDS,
        }),
      })
      .from(ministry)
      .limit(1);
    return row?.leads;
  };

  it('is waiting while the Ministry is archived, except for information', async () => {
    await db
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, KIDS));
    expect(await holderLeads(leadsMinistry)).toBe(false);
    expect(await holderLeads(isMinistryLeaderForInformationOnly)).toBe(true);
  });

  it.each(CONDITIONS)('%s: an ended membership', async (_, leads) => {
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date() })
      .where(eq(ministryMembership.ministryId, KIDS));
    expect(await holderLeads(leads)).toBe(false);
  });

  it.each(CONDITIONS)('%s: a profile that left', async (_, leads) => {
    await db
      .update(volunteer)
      .set({ leftAt: new Date() })
      .where(eq(volunteer.userId, HOLDER));
    expect(await holderLeads(leads)).toBe(false);
  });

  it.each(
    CONDITIONS,
  )('%s: a Ministry that belongs to another Church', async (_, leads) => {
    await db
      .update(ministry)
      .set({ churchId: OTHER_CHURCH, name: 'Moved Kids' })
      .where(eq(ministry.id, KIDS));
    expect(await holderLeads(leads)).toBe(false);
  });

  it.each(
    CONDITIONS,
  )('%s: a membership or a profile of another Church', async (_, leads) => {
    await db
      .update(ministryMembership)
      .set({ churchId: OTHER_CHURCH })
      .where(eq(ministryMembership.ministryId, KIDS));
    expect(await holderLeads(leads)).toBe(false);
    await db
      .update(ministryMembership)
      .set({ churchId: CHURCH })
      .where(eq(ministryMembership.ministryId, KIDS));
    expect(await holderLeads(leads)).toBe(true);
    await db
      .update(volunteer)
      .set({ churchId: OTHER_CHURCH })
      .where(eq(volunteer.userId, HOLDER));
    expect(await holderLeads(leads)).toBe(false);
  });
});

// Never run: each line must fail typecheck, or the directive itself does.
export function refusedInputs() {
  // @ts-expect-error a raw fragment in place of a column
  isChurchAdmin({ userId: sql`user_id`, churchId: CHURCH });
  // @ts-expect-error another column than the person's
  isChurchAdmin({ userId: volunteer.id, churchId: CHURCH });
  // @ts-expect-error another column than the Church's
  isChurchAdmin({ userId: CALLER, churchId: ministry.id });
  leadsMinistry({
    userId: CALLER,
    churchId: CHURCH,
    // @ts-expect-error a raw fragment in place of a column
    ministryId: sql`ministry_id`,
  });
  isMinistryLeaderForInformationOnly({
    userId: CALLER,
    churchId: CHURCH,
    // @ts-expect-error the id of something else than a Ministry
    ministryId: volunteer.id,
  });
}
