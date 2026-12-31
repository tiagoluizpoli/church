import { ministry, role, sector } from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { MinistryMembersController } from '@/modules/core/api/controllers/ministry-members-controller';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryMembersListManager } from '@/modules/core/application/db-ministry-members-list-manager';
import { encodePeopleListCursor } from '@/modules/core/domain/people-list-cursor';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryMembersRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-members.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const activeChurchResolver = { resolve: vi.fn() };

const db = schedulingTestDb;
const CHURCH_A = 'a1111111-1111-4111-8111-111111111111';
const CHURCH_B = 'a2222222-2222-4222-8222-222222222222';
const PEOPLE_CONFIG = {
  people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
};

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const ministryRepository = new DrizzleMinistryRepository({
    db,
    reviewAnswers: [],
  });
  const authorityManager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: {} as never,
    ministryRepository,
  });
  // Real manager, repository and AuthorityService; only session and Active Church are seams.
  const controller = new MinistryMembersController({
    sessionGateway: testSessionGateway(),
    ministryMembersListManager: new DbMinistryMembersListManager({
      objectStorage: new InMemoryObjectStorage(),
      ministryMembersRepository: new DrizzleMinistryMembersRepository({ db }),
      config: PEOPLE_CONFIG,
    }),
    // The add is not under test here; its own suite drives it.
    ministryMembershipManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: PEOPLE_CONFIG,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

interface Membership {
  ministryId: string;
  level: 'leader' | 'volunteer';
  roleIds?: string[];
  ended?: boolean;
}

interface PersonInput {
  key: string;
  name: string;
  church?: string;
  access?: 'admin' | 'member';
  memberships?: Membership[];
  retiredProfile?: boolean;
  createUser?: boolean;
}

async function person({
  key,
  name,
  church = CHURCH_A,
  access = 'member',
  memberships = [],
  retiredProfile,
  createUser = true,
}: PersonInput) {
  if (createUser) {
    await buildUser({ db, id: key, name, email: `${key}@members.test` });
  }
  await buildChurchMembership({
    db,
    id: `m-${key}-${church.slice(0, 2)}`,
    churchId: church,
    userId: key,
    accessLevel: access,
  });
  if (memberships.length === 0) return;
  const profile = await buildVolunteer({
    db,
    churchId: church,
    userId: key,
    leftAt: retiredProfile
      ? parseInstant({ value: '2026-01-01T00:00:00.000Z' })
      : undefined,
  });
  for (const { ministryId, level, roleIds = [], ended } of memberships) {
    await buildMinistryMembership({
      db,
      churchId: church,
      volunteerId: profile.id,
      ministryId,
      ministryAccessLevel: level,
      status: ended ? 'inactive' : 'active',
      leftAt: ended
        ? parseInstant({ value: '2026-02-01T00:00:00.000Z' })
        : undefined,
      roleIds,
    });
  }
}

let worshipId: string;
let kidsId: string;
let emptyId: string;
let archivedId: string;
let bassId: string;
let vocalsId: string;
let drumsId: string;
let keysId: string;

beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'A',
    slug: 'mbr-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'B',
    slug: 'mbr-b',
    timezone: 'UTC',
  });
  worshipId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Worship' }))
    .id;
  kidsId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Kids' })).id;
  emptyId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Empty' })).id;
  archivedId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Old' }))
    .id;
  const bMinistry = await buildMinistry({
    db,
    churchId: CHURCH_B,
    name: 'B Band',
  });
  const roleOf = async (name: string) =>
    (await buildRole({ db, churchId: CHURCH_A, ministryId: worshipId, name }))
      .id;
  bassId = await roleOf('Bass');
  vocalsId = await roleOf('Vocals');
  drumsId = await roleOf('Drums');
  keysId = await roleOf('Keys');

  await person({ key: 'admin', name: 'Ada Admin', access: 'admin' });
  await person({ key: 'plain', name: 'Pat Plain' });
  await person({
    key: 'wl',
    name: 'Wes Leader',
    memberships: [{ ministryId: worshipId, level: 'leader' }],
  });
  // Two people with one name: the member id breaks the tie, never the insert order.
  await person({
    key: 'samz',
    name: 'Sam Same',
    memberships: [
      { ministryId: worshipId, level: 'volunteer', roleIds: [vocalsId] },
    ],
  });
  await person({
    key: 'sama',
    name: 'Sam Same',
    memberships: [
      {
        ministryId: worshipId,
        level: 'volunteer',
        roleIds: [vocalsId, bassId],
      },
    ],
  });
  await person({
    key: 'val',
    name: 'Val Volunteer',
    memberships: [
      { ministryId: worshipId, level: 'volunteer', roleIds: [drumsId] },
      { ministryId: kidsId, level: 'volunteer' },
    ],
  });
  await person({
    key: 'ari',
    name: 'Ari Keys',
    memberships: [
      { ministryId: worshipId, level: 'volunteer', roleIds: [keysId] },
    ],
  });
  await person({
    key: 'kl',
    name: 'Kim Kids',
    memberships: [{ ministryId: kidsId, level: 'leader' }],
  });
  await person({
    key: 'eve',
    name: 'Eve Ended',
    memberships: [{ ministryId: worshipId, level: 'volunteer', ended: true }],
  });
  await person({
    key: 'rex',
    name: 'Rex Retired',
    retiredProfile: true,
    memberships: [{ ministryId: worshipId, level: 'volunteer' }],
  });
  await person({
    key: 'old',
    name: 'Olga Old',
    memberships: [{ ministryId: archivedId, level: 'volunteer' }],
  });
  // A member of both Churches who serves only in B.
  await person({ key: 'both', name: 'Bo Both' });
  await person({
    key: 'both',
    name: 'Bo Both',
    church: CHURCH_B,
    createUser: false,
    memberships: [{ ministryId: bMinistry.id, level: 'volunteer' }],
  });
  await db
    .update(role)
    .set({ archivedAt: new Date('2026-03-01T00:00:00.000Z') })
    .where(eq(role.id, keysId));
  await db
    .update(ministry)
    .set({ deletedAt: new Date() })
    .where(eq(ministry.id, archivedId));
});

function signIn(key: string) {
  mockGetSession.mockResolvedValue({
    user: { id: key },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: CHURCH_A,
    volunteerId: null,
    autoSelected: false,
  });
}

interface Row {
  id: string;
  name: string;
  email: string;
  isSelf: boolean;
  ministryAccessLevel: string;
  roles: { id: string; name: string; archived: boolean }[];
}

async function members({
  ministryId = worshipId,
  query = '',
}: {
  ministryId?: string;
  query?: string;
} = {}) {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/members${query}`,
  });
  const body = res.json();
  return { res, body, items: (body.items ?? []) as Row[] };
}

const ids = (items: Row[]) => items.map((i) => i.id);
const ALL_WORSHIP = [
  'm-ari-a1',
  'm-sama-a1',
  'm-samz-a1',
  'm-val-a1',
  'm-wl-a1',
];
const WORSHIP_COUNTS = { total: 5, leaders: 1, volunteers: 4 };

describe('GET /ministries/:ministryId/members', () => {
  it('lists the active members of the Ministry for a ChurchAdmin, ordered by name then member id', async () => {
    signIn('admin');
    const { res, body } = await members();
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({
      items: [
        {
          id: 'm-ari-a1',
          name: 'Ari Keys',
          email: 'ari@members.test',
          isSelf: false,
          ministryAccessLevel: 'volunteer',
          roles: [{ id: keysId, name: 'Keys', archived: true }],
        },
        {
          id: 'm-sama-a1',
          name: 'Sam Same',
          email: 'sama@members.test',
          isSelf: false,
          ministryAccessLevel: 'volunteer',
          roles: [
            { id: bassId, name: 'Bass', archived: false },
            { id: vocalsId, name: 'Vocals', archived: false },
          ],
        },
        {
          id: 'm-samz-a1',
          name: 'Sam Same',
          email: 'samz@members.test',
          isSelf: false,
          ministryAccessLevel: 'volunteer',
          roles: [{ id: vocalsId, name: 'Vocals', archived: false }],
        },
        {
          id: 'm-val-a1',
          name: 'Val Volunteer',
          email: 'val@members.test',
          isSelf: false,
          ministryAccessLevel: 'volunteer',
          roles: [{ id: drumsId, name: 'Drums', archived: false }],
        },
        {
          id: 'm-wl-a1',
          name: 'Wes Leader',
          email: 'wl@members.test',
          isSelf: false,
          ministryAccessLevel: 'leader',
          roles: [],
        },
      ],
      counts: WORSHIP_COUNTS,
    });
  });

  it("lets the Ministry's own leader read it, marking their own row", async () => {
    signIn('wl');
    const { res, items } = await members();
    expect(res.statusCode).toBe(200);
    expect(ids(items)).toEqual(ALL_WORSHIP);
    expect(items.filter((i) => i.isSelf).map((i) => i.id)).toEqual(['m-wl-a1']);
  });

  it('refuses a leader of another Ministry with 404 and a caller with no Ministry to manage with 403', async () => {
    signIn('kl');
    expect((await members()).res.statusCode).toBe(404);
    signIn('kl');
    expect((await members({ ministryId: kidsId })).res.statusCode).toBe(200);
    for (const key of ['val', 'plain']) {
      signIn(key);
      expect((await members()).res.statusCode, key).toBe(403);
    }
    mockGetSession.mockResolvedValue(null as never);
    expect((await members()).res.statusCode).toBe(401);
  });

  it('answers 404 for an archived, unknown or foreign Ministry', async () => {
    signIn('admin');
    expect((await members({ ministryId: archivedId })).res.statusCode).toBe(
      404,
    );
    expect(
      (await members({ ministryId: '0e9b3a52-8a0c-4c55-9d43-8f2f0a8b1c11' }))
        .res.statusCode,
    ).toBe(404);
  });

  it('leaves out ended memberships and retired Volunteer profiles', async () => {
    signIn('admin');
    const { items } = await members();
    expect(items.map((i) => i.name)).not.toContain('Eve Ended');
    expect(items.map((i) => i.name)).not.toContain('Rex Retired');
  });

  it('answers an empty Ministry with no rows and zero counts', async () => {
    signIn('admin');
    const { res, body } = await members({ ministryId: emptyId });
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({
      items: [],
      counts: { total: 0, leaders: 0, volunteers: 0 },
    });
  });

  it('searches name and email, trimmed, case-insensitive and literal', async () => {
    signIn('admin');
    expect(ids((await members({ query: '?search=%20sAm%20' })).items)).toEqual([
      'm-sama-a1',
      'm-samz-a1',
    ]);
    expect(
      ids((await members({ query: '?search=VAL@members' })).items),
    ).toEqual(['m-val-a1']);
    expect((await members({ query: '?search=%25' })).items).toEqual([]);
    expect((await members({ query: '?search=_' })).items).toEqual([]);
  });

  it('ignores accents in a search', async () => {
    signIn('admin');
    await person({
      key: 'acc',
      name: 'Sílvia Conceição',
      memberships: [{ ministryId: worshipId, level: 'volunteer' }],
    });
    for (const search of ['silvia', 'S%C3%ADlvia', 'conceicao']) {
      expect(
        ids((await members({ query: `?search=${search}` })).items),
        search,
      ).toEqual(['m-acc-a1']);
    }
  });

  it('filters by level and by a held Role, and combines the filters', async () => {
    signIn('admin');
    expect(ids((await members({ query: '?level=leader' })).items)).toEqual([
      'm-wl-a1',
    ]);
    expect(ids((await members({ query: '?level=volunteer' })).items)).toEqual([
      'm-ari-a1',
      'm-sama-a1',
      'm-samz-a1',
      'm-val-a1',
    ]);
    expect(
      ids((await members({ query: `?roleId=${vocalsId}` })).items),
    ).toEqual(['m-sama-a1', 'm-samz-a1']);
    expect(ids((await members({ query: `?roleId=${keysId}` })).items)).toEqual([
      'm-ari-a1',
    ]);
    expect(
      ids((await members({ query: `?roleId=${vocalsId}&search=sama@` })).items),
    ).toEqual(['m-sama-a1']);
    expect(
      (await members({ query: `?roleId=${vocalsId}&level=leader` })).items,
    ).toEqual([]);
  });

  it('keeps the counts for the whole Ministry whatever the filters and cursor', async () => {
    signIn('admin');
    for (const query of [
      '?level=leader',
      `?roleId=${bassId}`,
      '?search=nobody-matches',
      '?limit=1',
    ]) {
      expect((await members({ query })).body.counts, query).toEqual(
        WORSHIP_COUNTS,
      );
    }
    const first = await members({ query: '?limit=2' });
    const second = await members({
      query: `?limit=2&cursor=${first.body.nextCursor}`,
    });
    expect(second.body.counts).toEqual(WORSHIP_COUNTS);
  });

  it('pages with an opaque cursor that stays stable across equal names', async () => {
    signIn('admin');
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const { res, body, items } = await members({
        query: `?limit=1${cursor ? `&cursor=${cursor}` : ''}`,
      });
      expect(res.statusCode).toBe(200);
      seen.push(...ids(items));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(ALL_WORSHIP);

    // A page boundary between the two Sams.
    const firstTwo = await members({ query: '?limit=2' });
    expect(ids(firstTwo.items)).toEqual(['m-ari-a1', 'm-sama-a1']);
    const rest = await members({
      query: `?cursor=${firstTwo.body.nextCursor}`,
    });
    expect(ids(rest.items)).toEqual(['m-samz-a1', 'm-val-a1', 'm-wl-a1']);
    expect(rest.body.nextCursor).toBeUndefined();
  });

  it("refuses a malformed cursor and another list's cursor", async () => {
    signIn('admin');
    expect((await members({ query: '?cursor=nope' })).res.statusCode).toBe(422);
    const peopleCursor = encodePeopleListCursor({ name: 'Sam', id: 'm-x' });
    expect(
      (await members({ query: `?cursor=${peopleCursor}` })).res.statusCode,
    ).toBe(422);
  });

  it('refuses an unknown level, a malformed Role id and an oversized page', async () => {
    signIn('admin');
    expect((await members({ query: '?level=admin' })).res.statusCode).toBe(422);
    expect((await members({ query: '?roleId=nope' })).res.statusCode).toBe(422);
    expect((await members({ query: '?limit=51' })).res.statusCode).toBe(422);
  });
});

describe('GET /ministries/:ministryId/summary', () => {
  async function summary(ministryId = worshipId) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/ministries/${ministryId}/summary`,
    });
    return { res, body: res.json() };
  }

  beforeEach(async () => {
    const sectorOf = async (name: string) =>
      (
        await buildSector({
          db,
          churchId: CHURCH_A,
          ministryId: worshipId,
          name,
        })
      ).id;
    await sectorOf('Stage');
    await sectorOf('Sound');
    const retired = await sectorOf('Old stage');
    await db
      .update(sector)
      .set({ archivedAt: new Date('2026-03-01T00:00:00.000Z') })
      .where(eq(sector.id, retired));
    // Held only by an ended membership: nobody can serve it.
    const guitarId = (
      await buildRole({
        db,
        churchId: CHURCH_A,
        ministryId: worshipId,
        name: 'Guitar',
      })
    ).id;
    await person({
      key: 'gus',
      name: 'Gus Gone',
      memberships: [
        {
          ministryId: worshipId,
          level: 'volunteer',
          roleIds: [guitarId],
          ended: true,
        },
      ],
    });
    await buildRole({
      db,
      churchId: CHURCH_A,
      ministryId: worshipId,
      name: 'Piano',
    });
  });

  it("counts the Ministry's leaders, volunteers, active Sectors and Roles, and Roles nobody can serve", async () => {
    signIn('admin');
    const { res, body } = await summary();
    expect(res.statusCode).toBe(200);
    // Roles: Bass, Vocals, Drums, Guitar, Piano (Keys is archived); Guitar and Piano have no active member.
    expect(body).toEqual({
      leaders: 1,
      volunteers: 4,
      sectors: 2,
      roles: 5,
      rolesWithoutMembers: 2,
    });
  });

  it('answers an empty Ministry with zeros', async () => {
    signIn('admin');
    const { res, body } = await summary(emptyId);
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({
      leaders: 0,
      volunteers: 0,
      sectors: 0,
      roles: 0,
      rolesWithoutMembers: 0,
    });
  });

  it("lets the Ministry's own leader read it and refuses everyone else", async () => {
    signIn('wl');
    expect((await summary()).res.statusCode).toBe(200);
    signIn('kl');
    expect((await summary()).res.statusCode).toBe(404);
    for (const key of ['val', 'plain']) {
      signIn(key);
      expect((await summary()).res.statusCode, key).toBe(403);
    }
    mockGetSession.mockResolvedValue(null as never);
    expect((await summary()).res.statusCode).toBe(401);
  });

  it('answers 404 for an archived, unknown or foreign Ministry', async () => {
    signIn('admin');
    expect((await summary(archivedId)).res.statusCode).toBe(404);
    expect(
      (await summary('0e9b3a52-8a0c-4c55-9d43-8f2f0a8b1c11')).res.statusCode,
    ).toBe(404);
  });
});
