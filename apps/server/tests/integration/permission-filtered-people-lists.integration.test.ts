import {
  invitation as churchInvitation,
  member,
  ministry,
  ministryInvitation,
  ministryMembership,
  user,
  volunteer,
} from '@church/db';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbInvitationListManager } from '@/modules/core/application/db-invitation-list-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { InvitationListKind } from '@/modules/core/domain/entities/invitation-list-item';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleInvitationListRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-list.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  AWKWARD_LEADER,
  type AwkwardMinistries,
  addAwkwardMinistries,
} from '@/tests/test-support/awkward-ministries';
import {
  ADMIN_OFFER_SECRETS,
  type AwkwardPeople,
  addAwkwardPeople,
  awkwardEmail,
  awkwardMemberId,
  IN_NO_MINISTRY,
  OUTSIDERS,
} from '@/tests/test-support/awkward-people';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import {
  SEEDED_ADMIN,
  SEEDED_LEADER_OF_ONE,
  SEEDED_PLAIN_MEMBER,
  SEEDED_VOLUNTEER,
  seedDevelopmentChurch,
  seededUserId,
  startChurchApp,
} from '@/tests/test-support/seeded-church-app';

/** The most one page gives. */
const FULL_PAGE = 50;
/** Small enough that every caller here has a second page. */
const SMALL_PAGE = 3;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
const ANY_STATUS = 'status=pending,expired,closed';

interface NamedRow {
  id: string;
  name: string;
}

interface PersonRow extends NamedRow {
  email: string;
  isAdmin: boolean;
  isFinance: boolean;
  ministries: (NamedRow & { ministryAccessLevel: string })[];
}

interface PersonCard {
  ministryId: string;
  ministryAccessLevel: string;
  canEditRoles: boolean;
  canEndMembership: boolean;
  canChangeMinistryAccess: boolean;
  canDropLeadership: boolean;
}

interface InvitationRow {
  kind: InvitationListKind;
  id: string;
  ministryId?: string;
  email: string;
  status: string;
  displayStatus: 'pending' | 'expired' | 'closed';
  ministryAccessLevel?: string;
  churchInvitationId?: string;
  churchAccessLevel?: string;
  canResend: boolean;
  canRevoke: boolean;
}

let app: FastifyTypedInstance;
let churchId: ChurchId;
let awkward: AwkwardMinistries;
let people: AwkwardPeople;

beforeAll(async () => {
  const seeded = await seedDevelopmentChurch();
  churchId = seeded.churchId;
  awkward = await addAwkwardMinistries({ db, ...seeded });
  const inviterId = await seededUserId(SEEDED_ADMIN);
  people = await addAwkwardPeople({ db, ...seeded, awkward, inviterId });
  app = await startChurchApp({ churchId });
}, 120_000);

afterAll(async () => {
  await app?.close();
});

/** What one caller gets over HTTP. */
function callerOf(userId: string) {
  const get = async (url: string) =>
    app.inject({
      method: 'GET',
      url: `/api/v1${url}`,
      headers: { 'x-user': userId },
    });
  const read = async (url: string) => {
    const response = await get(url);
    expect(response.statusCode, url).toBe(200);
    return response.json();
  };
  /** Every page of a list, the counts and options checked to repeat. */
  const walk = async <TRow>(url: string, limit = FULL_PAGE) => {
    const items: TRow[] = [];
    const first = await read(`${url}&limit=${limit}`);
    const { counts, options } = first;
    let page = first;
    let pages = 1;
    items.push(...page.items);
    while (page.nextCursor) {
      const cursor = encodeURIComponent(page.nextCursor);
      page = await read(`${url}&limit=${limit}&cursor=${cursor}`);
      pages += 1;
      expect(page.counts).toEqual(counts);
      expect(page.options).toEqual(options);
      items.push(...page.items);
    }
    return { items, counts, options, pages };
  };
  return {
    get,
    read,
    walk,
    people: (query = '', limit?: number) =>
      walk<PersonRow>(`/people?${query}`, limit),
    invitations: (query = ANY_STATUS, limit?: number) =>
      walk<InvitationRow>(`/invitations?${query}`, limit),
  };
}

const callerNamed = async (email: string) =>
  callerOf(await seededUserId(email));
const admin = () => callerNamed(SEEDED_ADMIN);

const LEADERS = [
  ['one', async () => seededUserId(SEEDED_LEADER_OF_ONE), 1],
  ['several', async () => AWKWARD_LEADER, 3],
] as const;

const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);

/** The Church's active Ministries by name, read past every list. */
const activeMinistries = () =>
  db
    .select({ id: ministry.id, name: ministry.name })
    .from(ministry)
    .where(and(eq(ministry.churchId, churchId), isNull(ministry.deletedAt)))
    .orderBy(asc(ministry.name), asc(ministry.id));

/** Every Church Member, in the list's order. */
const everyMember = () =>
  db
    .select({ id: member.id, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, churchId))
    .orderBy(sql`${user.name} COLLATE "C"`, sql`${member.id} COLLATE "C"`);

/** Who is in which active Ministry, as `<member> <Ministry>`. */
async function everyMembership(): Promise<string[]> {
  const rows = await db
    .select({ memberId: member.id, ministryId: ministry.id })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
    .innerJoin(
      member,
      and(
        eq(member.userId, volunteer.userId),
        eq(member.organizationId, churchId),
      ),
    )
    .where(
      and(
        eq(volunteer.churchId, churchId),
        isNull(volunteer.leftAt),
        eq(ministryMembership.status, 'active'),
        eq(ministry.churchId, churchId),
        isNull(ministry.deletedAt),
      ),
    )
    .orderBy(asc(member.id), asc(ministry.id));
  return rows.map(({ memberId, ministryId }) => `${memberId} ${ministryId}`);
}

function countsOf(rows: PersonRow[]) {
  const at = (level: string) =>
    rows.filter(({ ministries }) =>
      ministries.some((badge) => badge.ministryAccessLevel === level),
    ).length;
  return {
    total: rows.length,
    admins: rows.filter(({ isAdmin }) => isAdmin).length,
    finance: rows.filter(({ isFinance }) => isFinance).length,
    leaders: at('leader'),
    volunteers: at('volunteer'),
    withoutMinistry: rows.filter(({ ministries }) => ministries.length === 0)
      .length,
  };
}

const offerCountsOf = (rows: InvitationRow[]) => {
  const at = (word: InvitationRow['displayStatus']) =>
    rows.filter(({ displayStatus }) => displayStatus === word).length;
  return {
    pending: at('pending'),
    expired: at('expired'),
    closed: at('closed'),
  };
};

describe('the People list', () => {
  it('shows an admin every Church Member, those in no Ministry included', async () => {
    const { items, counts, options } = await (await admin()).people();
    const badges = items.flatMap(({ id, ministries }) =>
      ministries.map((badge) => `${id} ${badge.id}`),
    );

    expect(items.map(({ id, name, email }) => ({ id, name, email }))).toEqual(
      await everyMember(),
    );
    expect(badges.sort()).toEqual((await everyMembership()).sort());
    expect(counts).toEqual(countsOf(items));
    expect(options.ministries).toEqual(await activeMinistries());
    for (const key of IN_NO_MINISTRY) {
      const row = items.find(({ id }) => id === awkwardMemberId(key));
      expect(row?.ministries, key).toEqual([]);
    }
  });

  it('gives an admin exactly the people in no Ministry under that filter, as many as it counts', async () => {
    const caller = await admin();
    const { items, counts } = await caller.people();
    const inNone = items.filter(({ ministries }) => ministries.length === 0);

    expect(inNone.length).toBeGreaterThanOrEqual(IN_NO_MINISTRY.length);
    expect((await caller.people('ministryId=none')).items).toEqual(inNone);
    expect(counts.withoutMinistry).toBe(inNone.length);
  });

  describe.each(LEADERS)('for a leader of %s', (_label, whoIs, led) => {
    async function bothViews() {
      const all = await (await admin()).people();
      const leader = callerOf(await whoIs());
      const own = await leader.people();
      const ledIds = idsOf(own.options.ministries);
      const seen = all.items
        .map((row) => ({
          ...row,
          ministries: row.ministries.filter(({ id }) => ledIds.includes(id)),
        }))
        .filter(({ ministries }) => ministries.length > 0);
      return { all, leader, own, ledIds, seen };
    }

    it('shows only the people of those Ministries, with only those badges', async () => {
      const { all, own, ledIds, seen } = await bothViews();

      expect(ledIds).toHaveLength(led);
      expect(own.options.ministries).toEqual(
        all.options.ministries.filter(({ id }: NamedRow) =>
          ledIds.includes(id),
        ),
      );
      expect(seen.length).toBeGreaterThan(0);
      expect(own.items).toEqual(seen);
    });

    it('counts only them, and nobody in no Ministry', async () => {
      const { own, seen } = await bothViews();
      expect(own.counts).toEqual({ ...countsOf(seen), withoutMinistry: 0 });
    });

    it('answers the "no Ministry" filter with nobody', async () => {
      const { leader } = await bothViews();
      for (const more of ['', '&access=admin', '&access=volunteer']) {
        const { items } = await leader.people(`ministryId=none${more}`);
        expect(items, more).toEqual([]);
      }
    });

    it('walks the same people page by page', async () => {
      const { leader, own } = await bothViews();
      const walked = await leader.people('', SMALL_PAGE);
      expect(walked.pages).toBeGreaterThan(1);
      expect(walked.items).toEqual(own.items);
    });

    it('keeps each access filter inside those Ministries', async () => {
      const { leader, seen } = await bothViews();
      const at = (level: string) =>
        seen.filter(({ ministries }) =>
          ministries.some((badge) => badge.ministryAccessLevel === level),
        );
      expect((await leader.people('access=leader')).items).toEqual(
        at('leader'),
      );
      expect((await leader.people('access=volunteer')).items).toEqual(
        at('volunteer'),
      );
      expect((await leader.people('access=admin')).items).toEqual(
        seen.filter(({ isAdmin }) => isAdmin),
      );
    });

    it('narrows by a led Ministry, and answers any other as missing', async () => {
      const { leader, ledIds, seen } = await bothViews();
      for (const id of ledIds) {
        expect((await leader.people(`ministryId=${id}`)).items).toEqual(
          seen.filter(({ ministries }) => idsOf(ministries).includes(id)),
        );
      }
      const { servedId, archivedId, foreignId } = awkward;
      const missing = await leader.get(`/people?ministryId=${MISSING_ID}`);
      expect(missing.statusCode).toBe(404);
      for (const id of [servedId, archivedId, foreignId]) {
        const response = await leader.get(`/people?ministryId=${id}`);
        expect(response.statusCode, id).toBe(404);
        expect(response.json()).toEqual(missing.json());
      }
    });

    it('finds nobody outside by their exact name or address', async () => {
      const { all, leader, seen } = await bothViews();
      const outside = all.items.filter(({ id }) => !idsOf(seen).includes(id));
      expect(idsOf(outside)).toEqual(
        expect.arrayContaining(OUTSIDERS.map(awkwardMemberId)),
      );
      for (const key of OUTSIDERS) {
        for (const asked of [awkwardEmail(key), key]) {
          const search = `search=${encodeURIComponent(asked)}`;
          for (const more of ['', '&access=admin', '&ministryId=none']) {
            const url = `/people?${search}${more}`;
            expect((await leader.read(url)).items, url).toEqual([]);
          }
        }
      }
    });

    it('opens exactly the people it lists, and refuses the rest as missing', async () => {
      const { all, leader, own, ledIds } = await bothViews();
      const boss = await admin();
      const listed = new Set(idsOf(own.items));
      const missing = await leader.get('/people/no-such-member');
      expect(missing.statusCode).toBe(404);
      // All the awkward people, and enough of the seed's on both sides.
      const awkwardRows = all.items.filter(({ id }) =>
        id.startsWith('member-awkward'),
      );
      const asked = new Set([...awkwardRows, ...all.items.slice(0, 25)]);
      for (const { id } of asked) {
        const response = await leader.get(`/people/${id}`);
        expect(response.statusCode, id).toBe(listed.has(id) ? 200 : 404);
        const person = response.json();
        if (!listed.has(id)) {
          expect(person).toEqual(missing.json());
          continue;
        }
        const whole = await boss.read(`/people/${id}`);
        const facts = ({
          canEditRoles: _edit,
          canEndMembership: _end,
          canChangeMinistryAccess: _change,
          canDropLeadership: _drop,
          ...card
        }: PersonCard) => card;
        const isLed = (row: { ministryId: string }) =>
          ledIds.includes(row.ministryId);
        expect(person.ministries.map(facts), id).toEqual(
          whole.ministries.filter(isLed).map(facts),
        );
        expect(person.addableMinistries, id).toEqual(
          whole.addableMinistries.filter((row: NamedRow) =>
            ledIds.includes(row.id),
          ),
        );
        for (const card of person.ministries as PersonCard[]) {
          const serves = card.ministryAccessLevel === 'volunteer';
          expect(card.canEndMembership, id).toBe(serves);
          expect(card.canChangeMinistryAccess, id).toBe(false);
        }
      }
    });

    it('says nothing of a person’s Church access, not even that there is some', async () => {
      const { leader, own } = await bothViews();
      const boss = await admin();
      for (const { id } of own.items.slice(0, FULL_PAGE)) {
        const response = await leader.get(`/people/${id}`);
        expect(response.json(), id).not.toHaveProperty('churchAccess');
        expect(response.body, id).not.toMatch(/churchAccess|isOwner|isSelf/);
      }
      const [first] = own.items;
      const whole = await boss.read(`/people/${first?.id}`);
      expect(whole.churchAccess.canGiveRoles).toBe(true);
    });
  });

  it('tells an admin a person’s Church access, and that they may change it', async () => {
    const boss = await admin();
    const inside = await boss.read(
      `/people/${awkwardMemberId('awkward-admin-inside')}`,
    );
    expect(inside.churchAccess).toEqual({
      accessLevel: 'admin',
      isOwner: false,
      isSelf: false,
      canGiveRoles: true,
      roles: [{ role: 'admin', since: expect.any(String), canTakeAway: true }],
      givableRoles: [],
      ownershipTransfer: { pending: null, start: null },
    });
    const nowhere = await boss.read(
      `/people/${awkwardMemberId('awkward-nowhere')}`,
    );
    expect(nowhere.ministries).toEqual([]);
    expect(nowhere.addableMinistries).toEqual(await activeMinistries());
    expect(nowhere.volunteersInAnotherChurch).toBe(true);
    expect(nowhere.churchAccess.accessLevel).toBe('member');
  });

  it('shows a leader one side of a person who serves on both', async () => {
    const leader = callerOf(AWKWARD_LEADER);
    const id = awkwardMemberId('awkward-both-sides');
    const { items } = await leader.people('search=awkward-both-sides');
    expect(items.map(({ ministries }) => ministries)).toEqual([
      [
        expect.objectContaining({
          id: awkward.ledIds[0],
          ministryAccessLevel: 'volunteer',
        }),
      ],
    ]);
    const person = await leader.read(`/people/${id}`);
    expect(person.ministries).toHaveLength(1);
    for (const hidden of [awkward.servedId, awkward.archivedId]) {
      expect(JSON.stringify(person)).not.toContain(hidden);
    }
  });
});

describe('the Invitation list', () => {
  it('shows an admin every admin invitation and Ministry Invitation', async () => {
    const { items, counts, options } = await (await admin()).invitations();
    const adminOffers = await db
      .select({ id: churchInvitation.id })
      .from(churchInvitation)
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          eq(churchInvitation.offeredAccessRole, 'admin'),
          sql`${churchInvitation.status} <> 'accepted'`,
        ),
      )
      .orderBy(asc(churchInvitation.id));
    // An outstanding offer ends with its Ministry; its history stays.
    const ministryOffers = await db
      .select({ id: ministryInvitation.id })
      .from(ministryInvitation)
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      .where(
        and(
          eq(ministryInvitation.churchId, churchId),
          sql`${ministryInvitation.status} <> 'accepted'`,
          sql`(${ministryInvitation.status} <> 'pending' or ${ministry.deletedAt} is null)`,
        ),
      )
      .orderBy(asc(ministryInvitation.id));
    const shown = (kind: InvitationListKind) =>
      idsOf(items.filter((row) => row.kind === kind)).sort();

    expect(shown('church')).toEqual(idsOf(adminOffers).sort());
    expect(shown('ministry')).toEqual(idsOf(ministryOffers).sort());
    expect(counts).toEqual(offerCountsOf(items));
    expect(options).toEqual({
      ministries: await activeMinistries(),
      invitedAs: ['admin', 'leader', 'volunteer'],
    });
    const pairs = items.filter(({ id }) => people.pairedIds.includes(id));
    expect(
      pairs.map(({ churchInvitationId }) => churchInvitationId).sort(),
    ).toEqual(['pair-closed', 'pair-led', 'pair-two']);
    for (const { churchAccessLevel } of pairs) {
      expect(churchAccessLevel).toBe('admin');
    }
  });

  describe.each(LEADERS)('for a leader of %s', (_label, whoIs, led) => {
    async function bothViews() {
      const all = await (await admin()).invitations();
      const leader = callerOf(await whoIs());
      const own = await leader.invitations();
      const ledIds = idsOf(own.options.ministries);
      const isSeen = (row: InvitationRow) =>
        row.kind === 'ministry' && ledIds.includes(row.ministryId ?? '');
      // The whole row an admin gets, less its Church half and the actions on a
      // leader-level offer, which only an admin has.
      const asLeader = ({
        churchInvitationId: _church,
        churchAccessLevel: _access,
        ...row
      }: InvitationRow) => {
        const mayAct = row.ministryAccessLevel === 'volunteer';
        return {
          ...row,
          canResend: row.canResend && mayAct,
          canRevoke: row.canRevoke && mayAct,
        };
      };
      const seen = all.items.filter(isSeen).map(asLeader);
      return { all, leader, own, ledIds, seen, isSeen, asLeader };
    }

    it('shows only the offers of those Ministries, without their Church half', async () => {
      const { all, own, ledIds, seen } = await bothViews();
      expect(ledIds).toHaveLength(led);
      if (led > 1) {
        expect(idsOf(own.items)).toEqual(
          expect.arrayContaining(people.pairedIds),
        );
      }
      expect(own.items).toEqual(seen);
      expect(own.options).toEqual({
        ministries: all.options.ministries.filter(({ id }: NamedRow) =>
          ledIds.includes(id),
        ),
        invitedAs: ['leader', 'volunteer'],
      });
    });

    it('counts only those offers', async () => {
      const { own, seen } = await bothViews();
      expect(own.counts).toEqual(offerCountsOf(seen));
    });

    it('mentions no admin invitation and no Church half anywhere', async () => {
      const { leader } = await bothViews();
      const walked = JSON.stringify(await leader.invitations());
      expect(walked).not.toMatch(
        /churchInvitationId|churchAccessLevel|"admin"|"church"/,
      );
      for (const secret of [...ADMIN_OFFER_SECRETS, 'pair-hidden']) {
        expect(walked, secret).not.toContain(secret);
      }
    });

    it('finds no admin invitation by kind or by its exact address', async () => {
      const { leader, own } = await bothViews();
      const asked = await leader.invitations(`${ANY_STATUS}&invitedAs=admin`);
      expect(asked.items).toEqual([]);
      expect(asked.counts).toEqual(own.counts);
      for (const secret of [...ADMIN_OFFER_SECRETS, 'pair-hidden']) {
        const email = encodeURIComponent(awkwardEmail(secret));
        const found = await leader.invitations(`${ANY_STATUS}&email=${email}`);
        expect(found.items, secret).toEqual([]);
      }
    });

    it('walks the same offers page by page', async () => {
      const { leader, own } = await bothViews();
      const walked = await leader.invitations(ANY_STATUS, 2);
      if (led > 1) expect(walked.pages).toBeGreaterThan(2);
      expect(walked.items).toEqual(own.items);
    });

    it('answers a Ministry not led as missing', async () => {
      const { leader } = await bothViews();
      const { servedId, archivedId, foreignId } = awkward;
      const url = `/invitations?${ANY_STATUS}&ministryId=`;
      const missing = await leader.get(`${url}${MISSING_ID}`);
      expect(missing.statusCode).toBe(404);
      for (const id of [servedId, archivedId, foreignId]) {
        const response = await leader.get(`${url}${id}`);
        expect(response.statusCode, id).toBe(404);
        expect(response.json()).toEqual(missing.json());
      }
    });

    it('opens exactly the offers of those Ministries, in any state', async () => {
      const { leader, isSeen, asLeader } = await bothViews();
      const boss = await admin();
      const missing = await leader.get(`/invitations/ministry/${MISSING_ID}`);
      expect(missing.statusCode).toBe(404);
      const churchIds = await db
        .select({ id: churchInvitation.id })
        .from(churchInvitation)
        .where(eq(churchInvitation.offeredAccessRole, 'admin'))
        .orderBy(asc(churchInvitation.id));
      const ministryIds = await db
        .select({ id: ministryInvitation.id })
        .from(ministryInvitation)
        .where(eq(ministryInvitation.churchId, churchId))
        .orderBy(asc(ministryInvitation.id));
      for (const { id } of churchIds) {
        const response = await leader.get(`/invitations/church/${id}`);
        expect(response.statusCode, id).toBe(404);
        expect(response.json(), id).toEqual(missing.json());
      }
      expect(idsOf(churchIds)).toEqual(
        expect.arrayContaining([...ADMIN_OFFER_SECRETS]),
      );
      for (const { id } of ministryIds) {
        const url = `/invitations/ministry/${id}`;
        const whole: InvitationRow = await boss.read(url);
        const response = await leader.get(url);
        expect(response.statusCode, url).toBe(isSeen(whole) ? 200 : 404);
        expect(response.json(), url).toEqual(
          isSeen(whole) ? asLeader(whole) : missing.json(),
        );
      }
    });
  });

  it('opens an admin invitation for an admin', async () => {
    const boss = await admin();
    for (const id of ADMIN_OFFER_SECRETS) {
      expect(await boss.read(`/invitations/church/${id}`)).toMatchObject({
        id,
        churchInvitationId: id,
        churchAccessLevel: 'admin',
      });
    }
  });
});

describe('somebody who leads nothing', () => {
  it('is refused over HTTP before any list runs', async () => {
    const [offerId] = people.pairedIds;
    for (const email of [SEEDED_VOLUNTEER, SEEDED_PLAIN_MEMBER]) {
      const { get } = await callerNamed(email);
      for (const url of [
        '/people',
        `/people/${awkwardMemberId('awkward-nowhere')}`,
        '/invitations',
        '/invitations/church/secret-open',
        `/invitations/ministry/${offerId}`,
      ]) {
        expect((await get(url)).statusCode, `${email} ${url}`).toBe(403);
      }
    }
  });

  // Over HTTP the 403 comes first, so here the lists are asked past it, with
  // the caller's real rules and everybody's rows there.
  const authorityManager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: {} as never,
    ministryRepository: {} as never,
  });
  const peopleListManager = new DbPeopleListManager({
    peopleListRepository: new DrizzlePeopleListRepository({ db }),
    authorityManager,
    ownershipTransferManager: testOwnershipTransferManager({
      db,
      authorityManager,
    }),
    config: {
      people: { pageSize: 50, maxPageSize: 50, answersMaxPageSize: 50 },
    },
    grantableRoles: ['admin', 'finance'],
  });
  const invitationListManager = new DbInvitationListManager({
    invitationListRepository: new DrizzleInvitationListRepository({ db }),
    authorityManager,
    defaultPageSize: 50,
  });

  async function listsFor(email: string) {
    const userId = UserId.from(await seededUserId(email));
    const caller = { churchId, userId };
    const access = await authorityManager.resolveAccess(caller);
    const ofPeople = {
      churchId,
      visibleTo: { access, permission: 'core:people.view' as const },
    };
    const ofInvitations = {
      churchId,
      visibleTo: { access, permission: 'core:invitations.view' as const },
    };
    return {
      listPeople: (filters = {}) =>
        peopleListManager.list({ ...ofPeople, filters }),
      getPerson: (memberId: string) =>
        peopleListManager.get({ ...ofPeople, memberId, callerId: userId }),
      listInvitations: (filters = {}) =>
        invitationListManager.list({
          ...ofInvitations,
          userId,
          filters: { status: ['pending', 'expired', 'closed'], ...filters },
        }),
      getInvitation: (kind: InvitationListKind, id: string) =>
        invitationListManager.get({ ...ofInvitations, userId, kind, id }),
    };
  }

  it('gives an admin rows at the list itself, so an empty one below means something', async () => {
    const lists = await listsFor(SEEDED_ADMIN);
    const [offerId = ''] = people.pairedIds;
    const id = awkwardMemberId('awkward-nowhere');

    expect((await lists.listPeople()).items).toHaveLength(FULL_PAGE);
    expect((await lists.getPerson(id))?.id).toBe(id);
    expect((await lists.listInvitations()).items.length).toBeGreaterThan(0);
    expect(await lists.getInvitation('church', 'secret-open')).toBeDefined();
    expect(await lists.getInvitation('ministry', offerId)).toBeDefined();
  });

  describe.each([
    ['a plain Church Member', SEEDED_PLAIN_MEMBER],
    ['a Volunteer', SEEDED_VOLUNTEER],
  ])('%s, at the list itself', (_label, email) => {
    it('finds nobody in People, by no filter, and counts nobody', async () => {
      const { listPeople } = await listsFor(email);
      const address = awkwardEmail('awkward-nowhere');
      for (const filters of [
        {},
        { search: address },
        { ministryId: 'none' as const },
        { access: 'admin' as const },
        { access: 'volunteer' as const },
      ]) {
        expect(await listPeople(filters), JSON.stringify(filters)).toEqual({
          items: [],
          nextCursor: undefined,
          options: { ministries: [] },
          counts: {
            total: 0,
            admins: 0,
            finance: 0,
            leaders: 0,
            volunteers: 0,
            withoutMinistry: 0,
          },
        });
      }
    });

    it('opens nobody', async () => {
      const { getPerson } = await listsFor(email);
      for (const key of [...OUTSIDERS, 'awkward-both-sides']) {
        expect(await getPerson(awkwardMemberId(key)), key).toBeUndefined();
      }
    });

    it('finds no invitation, by no filter, and counts none', async () => {
      const { listInvitations } = await listsFor(email);
      for (const filters of [
        {},
        { email: awkwardEmail('secret-open') },
        { invitedAs: 'admin' as const },
        { invitedAs: 'volunteer' as const },
      ]) {
        expect(await listInvitations(filters), JSON.stringify(filters)).toEqual(
          {
            items: [],
            nextCursor: undefined,
            options: { ministries: [], invitedAs: ['leader', 'volunteer'] },
            counts: { pending: 0, expired: 0, closed: 0 },
          },
        );
      }
    });

    it('opens no invitation', async () => {
      const { getInvitation } = await listsFor(email);
      for (const id of [...ADMIN_OFFER_SECRETS, 'pair-led']) {
        expect(await getInvitation('church', id), id).toBeUndefined();
      }
      for (const id of people.pairedIds) {
        expect(await getInvitation('ministry', id), id).toBeUndefined();
      }
    });
  });
});
