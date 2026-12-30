import {
  grantChurchRole,
  ministry,
  ministryMembership,
  role,
  volunteer,
} from '@church/db';
import { parseInstant } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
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
import { PeopleController } from '@/modules/core/api/controllers/people-controller';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry, buildRole } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildRoleQualification,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const activeChurchResolver = { resolve: vi.fn() };

const db = schedulingTestDb;
const CHURCH_A = '91111111-1111-4111-8111-111111111111';
const CHURCH_B = '92222222-2222-4222-8222-222222222222';

let app: FastifyTypedInstance;
let worshipId: string;
let kidsId: string;
let ushersId: string;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const authorityManager = new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: {} as never,
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
  });
  // Real manager, repository and AuthorityService; only session and Active Church are seams.
  const controller = new PeopleController({
    sessionGateway: testSessionGateway(),
    peopleListManager: new DbPeopleListManager({
      peopleListRepository: new DrizzlePeopleListRepository({ db }),
      authorityManager,
      ownershipTransferManager: testOwnershipTransferManager({
        db,
        authorityManager,
      }),
      config: {
        people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
      },
      grantableRoles: ['admin', 'finance'],
    }),
    churchAccessManager: {} as never,
    ownershipTransferManager: {} as never,
    ministryMembershipManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: {
      people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
    },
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

interface PersonInput {
  key: string;
  name?: string;
  church?: string;
  access?: 'admin' | 'member';
  /** Ministry id → level; omit for no Volunteer profile at all. */
  serves?: Record<string, 'leader' | 'volunteer'>;
  endedIn?: string[];
  retiredProfile?: boolean;
  /** False when the User already exists (a member of a second Church). */
  createUser?: boolean;
}

async function person({
  key,
  name = key,
  church = CHURCH_A,
  access = 'member',
  serves,
  endedIn = [],
  retiredProfile,
  createUser = true,
}: PersonInput) {
  if (createUser) {
    await buildUser({ db, id: key, name, email: `${key}@people.test` });
  }
  await buildChurchMembership({
    db,
    id: `m-${key}-${church.slice(0, 2)}`,
    churchId: church,
    userId: key,
    accessLevel: access,
  });
  if (!serves && endedIn.length === 0 && !retiredProfile) return;
  const volunteer = await buildVolunteer({
    db,
    churchId: church,
    userId: key,
    leftAt: retiredProfile
      ? parseInstant({ value: '2026-01-01T00:00:00.000Z' })
      : undefined,
  });
  const memberships = [
    ...Object.entries(serves ?? {}).map(([ministryId, level]) => ({
      ministryId,
      level,
      status: 'active' as const,
    })),
    ...endedIn.map((ministryId) => ({
      ministryId,
      level: 'volunteer' as const,
      status: 'inactive' as const,
    })),
  ];
  for (const { ministryId, level, status } of memberships) {
    await buildMinistryMembership({
      db,
      churchId: church,
      volunteerId: volunteer.id,
      ministryId,
      ministryAccessLevel: level,
      status,
      roleIds: [],
    });
  }
}

beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'A',
    slug: 'ppl-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'B',
    slug: 'ppl-b',
    timezone: 'UTC',
  });
  worshipId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Worship' }))
    .id;
  kidsId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Kids' })).id;
  ushersId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Ushers' }))
    .id;
  const archived = await buildMinistry({ db, churchId: CHURCH_A, name: 'Old' });
  const bMinistry = await buildMinistry({
    db,
    churchId: CHURCH_B,
    name: 'B Band',
  });
  await person({ key: 'admin', name: 'Ada Admin', access: 'admin' }); // no Volunteer profile
  await person({ key: 'plain', name: 'Pat Plain' });
  await person({
    key: 'wl',
    name: 'Wes Leader',
    serves: { [worshipId]: 'leader' },
  });
  await person({
    key: 'ml',
    name: 'Mia Both',
    serves: { [worshipId]: 'leader', [kidsId]: 'leader' },
  });
  // Leads Worship but only volunteers in Kids: gains no Kids visibility.
  await person({
    key: 'wlkv',
    name: 'Walt Mixed',
    serves: { [worshipId]: 'leader', [kidsId]: 'volunteer' },
  });
  await person({
    key: 'shared',
    name: 'Sam Shared',
    serves: { [worshipId]: 'volunteer', [kidsId]: 'volunteer' },
  });
  await person({
    key: 'kidsvol',
    name: 'Kai Kids',
    serves: { [kidsId]: 'volunteer' },
  });
  await person({ key: 'ended', name: 'Eve Ended', endedIn: [worshipId] });
  await person({ key: 'retired', name: 'Rex Retired', retiredProfile: true });
  await person({
    key: 'archived',
    name: 'Ari Archived',
    serves: { [archived.id]: 'volunteer' },
  });
  await db
    .update(ministry)
    .set({ deletedAt: new Date() })
    .where(eq(ministry.id, archived.id));
  // Belongs to both Churches but volunteers only in B.
  await person({ key: 'both', name: 'Bo Both' });
  await person({
    key: 'both',
    name: 'Bo Both',
    church: CHURCH_B,
    serves: { [bMinistry.id]: 'volunteer' },
    createUser: false,
  });
  // The foreign-Church data the isolation assertions rely on really exists.
  const foreign = await db
    .select({ id: ministryMembership.id })
    .from(ministryMembership)
    .where(eq(ministryMembership.ministryId, bMinistry.id));
  expect(foreign).toHaveLength(1);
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
  isAdmin: boolean;
  isOwner: boolean;
  isFinance: boolean;
  ministries: { id: string; name: string; ministryAccessLevel: string }[];
}

async function list(query = '') {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/people${query}`,
  });
  const body = res.json();
  return { res, body, items: (body.items ?? []) as Row[] };
}

const names = (items: Row[]) => items.map((i) => i.name);

describe('GET /people', () => {
  it('lets an admin see every member including Ministry-less ones, once each, with current Ministries only', async () => {
    signIn('admin');
    const { res, items, body } = await list();
    expect(res.statusCode).toBe(200);
    expect(names(items)).toEqual([
      'Ada Admin',
      'Ari Archived',
      'Bo Both',
      'Eve Ended',
      'Kai Kids',
      'Mia Both',
      'Pat Plain',
      'Rex Retired',
      'Sam Shared',
      'Walt Mixed',
      'Wes Leader',
    ]);
    // The first admin of an empty Church is its Owner, never badged Administrador.
    expect(items.find((i) => i.name === 'Ada Admin')).toMatchObject({
      isOwner: true,
      isAdmin: false,
      ministries: [],
    });
    expect(items.find((i) => i.name === 'Eve Ended')?.ministries).toEqual([]);
    expect(items.find((i) => i.name === 'Rex Retired')?.ministries).toEqual([]);
    expect(items.find((i) => i.name === 'Ari Archived')?.ministries).toEqual(
      [],
    );
    expect(
      items.find((i) => i.name === 'Mia Both')?.ministries.map((m) => m.name),
    ).toEqual(['Kids', 'Worship']);
    expect(items.find((i) => i.name === 'Bo Both')?.ministries).toEqual([]);
    expect(
      body.options.ministries.map((m: { name: string }) => m.name),
    ).toEqual(['Kids', 'Ushers', 'Worship']);
  });

  it('shows a leader only members of led Ministries, deduplicated, with only led Ministries', async () => {
    signIn('wlkv');
    const { items, body } = await list();
    expect(names(items)).toEqual([
      'Mia Both',
      'Sam Shared',
      'Walt Mixed',
      'Wes Leader',
    ]);
    for (const item of items) {
      expect(item.ministries.map((m) => m.name)).toEqual(['Worship']);
    }
    expect(body.options.ministries).toEqual([
      { id: worshipId, name: 'Worship' },
    ]);
    expect(JSON.stringify(body)).not.toContain('Kids');
  });

  it('shows a two-Ministry leader the union without duplicates', async () => {
    signIn('ml');
    const { items } = await list();
    expect(names(items)).toEqual([
      'Kai Kids',
      'Mia Both',
      'Sam Shared',
      'Walt Mixed',
      'Wes Leader',
    ]);
  });

  it('refuses a volunteer, plain member and anonymous caller', async () => {
    for (const key of ['shared', 'plain']) {
      signIn(key);
      expect((await list()).res.statusCode).toBe(403);
    }
    mockGetSession.mockResolvedValue(null as never);
    expect((await list()).res.statusCode).toBe(401);
  });

  it('searches name and email literally and case-insensitively', async () => {
    signIn('admin');
    expect(names((await list('?search=%20WES%20')).items)).toEqual([
      'Wes Leader',
    ]);
    expect(names((await list('?search=plain@PEOPLE')).items)).toEqual([
      'Pat Plain',
    ]);
    expect((await list('?search=%25')).items).toEqual([]);
    expect((await list('?search=_')).items).toEqual([]);
  });

  it('matches %, _ and \\ in a search literally', async () => {
    signIn('admin');
    for (const [key, name] of [
      ['pct', '50% Off'],
      ['und', 'A_B'],
      ['bsl', 'Back\\Slash'],
    ] as const) {
      await person({ key, name });
    }

    for (const [search, expected] of [
      ['%25', '50% Off'],
      ['_', 'A_B'],
      ['%5C', 'Back\\Slash'],
    ] as const) {
      expect(names((await list(`?search=${search}`)).items), search).toEqual([
        expected,
      ]);
    }
  });

  it('ignores accents, with pages and counts agreeing', async () => {
    signIn('admin');
    await person({ key: 'acc1', name: 'Sílvia Conceição' });
    await person({ key: 'acc2', name: 'Silvia Souza' });

    for (const search of ['silvia', 'S%C3%ADlvia']) {
      expect(names((await list(`?search=${search}`)).items), search).toEqual([
        'Silvia Souza',
        'Sílvia Conceição',
      ]);
    }
    expect(names((await list('?search=conceicao')).items)).toEqual([
      'Sílvia Conceição',
    ]);
    const first = await list('?limit=1&search=silvia');
    const second = await list(
      `?limit=1&search=silvia&cursor=${first.body.nextCursor}`,
    );
    expect(names([...first.items, ...second.items])).toEqual([
      'Silvia Souza',
      'Sílvia Conceição',
    ]);
    expect(second.body.nextCursor).toBeUndefined();
  });

  it('combines Ministry and Access on the same membership', async () => {
    signIn('admin');
    expect(names((await list(`?ministryId=${worshipId}`)).items)).toEqual([
      'Mia Both',
      'Sam Shared',
      'Walt Mixed',
      'Wes Leader',
    ]);
    expect(
      names((await list(`?ministryId=${kidsId}&access=leader`)).items),
    ).toEqual(['Mia Both']);
    expect(
      names((await list(`?ministryId=${kidsId}&access=volunteer`)).items),
    ).toEqual(['Kai Kids', 'Sam Shared', 'Walt Mixed']);
    expect(names((await list('?access=owner')).items)).toEqual(['Ada Admin']);
    expect((await list('?access=admin')).items).toEqual([]);
    expect(names((await list('?access=leader')).items)).toEqual([
      'Mia Both',
      'Walt Mixed',
      'Wes Leader',
    ]);
    // Owner is Church-wide but still honors the Ministry filter.
    expect((await list(`?access=owner&ministryId=${kidsId}`)).items).toEqual(
      [],
    );
  });

  it('applies a leader filter inside the leader scope', async () => {
    signIn('wl');
    expect(names((await list('?access=volunteer')).items)).toEqual([
      'Sam Shared',
    ]);
    expect((await list('?access=admin')).items).toEqual([]);
  });

  it('pages deterministically across equal names', async () => {
    signIn('admin');
    for (const n of ['a', 'b', 'c']) {
      await person({ key: `twin-${n}`, name: 'Twin Name' });
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const { body, res } = await list(
        `?limit=4&search=twin${cursor ? `&cursor=${cursor}` : ''}`,
      );
      expect(res.statusCode).toBe(200);
      seen.push(...body.items.map((i: Row) => i.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(['m-twin-a-91', 'm-twin-b-91', 'm-twin-c-91']);
    const first = await list('?limit=2&search=twin');
    expect(first.items).toHaveLength(2);
    expect(first.body.nextCursor).toBeDefined();
    const second = await list(
      `?limit=2&search=twin&cursor=${first.body.nextCursor}`,
    );
    expect(second.items.map((i) => i.id)).toEqual(['m-twin-c-91']);
    expect(second.body.nextCursor).toBeUndefined();
  });

  it('rejects invalid filters, cursors and limits with 422', async () => {
    signIn('admin');
    for (const q of [
      '?access=Owner',
      '?access=ministry-leader',
      '?cursor=nope',
      '?limit=0',
      '?limit=51',
      '?ministryId=not-a-uuid',
      '?ministryId=None',
      '?ministryId=',
      '?search=',
    ]) {
      const { res, body } = await list(q);
      expect(res.statusCode, q).toBe(422);
      expect(body.error).toBe('VALIDATION_ERROR');
    }
  });

  it('answers out-of-scope, archived, foreign and missing Ministry filters alike', async () => {
    const missing = '99999999-9999-4999-8999-999999999999';
    const bodies: unknown[] = [];
    signIn('wl');
    for (const id of [kidsId, missing]) {
      const { res, body } = await list(`?ministryId=${id}`);
      expect(res.statusCode).toBe(404);
      expect(body.error).toBe('NOT_FOUND');
      bodies.push(body);
    }
    expect(bodies[0]).toEqual(bodies[1]);
    signIn('admin');
    expect((await list(`?ministryId=${missing}`)).res.statusCode).toBe(404);
  });

  it('counts the whole admin scope, ignoring filters and the cursor', async () => {
    signIn('admin');
    const expected = {
      total: 11,
      // Ada is the Owner, not an Admin.
      admins: 0,
      finance: 0,
      leaders: 3,
      volunteers: 3,
      withoutMinistry: 6,
    };
    const first = await list('?limit=1');
    expect(first.body.counts).toEqual(expected);
    const next = await list(`?limit=1&cursor=${first.body.nextCursor}`);
    expect(next.body.counts).toEqual(expected);
    const filtered = await list(`?ministryId=${kidsId}&access=leader`);
    expect(filtered.body.counts).toEqual(expected);
  });

  it('counts only the members a leader can see', async () => {
    signIn('wlkv');
    // Walt volunteers in Kids, which this leader cannot see.
    expect((await list('?search=wes')).body.counts).toEqual({
      total: 4,
      admins: 0,
      finance: 0,
      leaders: 3,
      volunteers: 1,
      withoutMinistry: 0,
    });
  });

  describe('the "no Ministry" Ministry filter', () => {
    const NO_MINISTRY = [
      'Ada Admin',
      'Ari Archived',
      'Bo Both',
      'Eve Ended',
      'Pat Plain',
      'Rex Retired',
    ];

    it('keeps exactly the members the withoutMinistry count counts', async () => {
      signIn('admin');
      const { res, items, body } = await list('?ministryId=none');
      expect(res.statusCode).toBe(200);
      expect(names(items)).toEqual(NO_MINISTRY);
      expect(items).toHaveLength(body.counts.withoutMinistry);
      expect(body.counts.total).toBe(11);
    });

    it('combines with search and with paging', async () => {
      signIn('admin');
      expect(names((await list('?ministryId=none&search=pat')).items)).toEqual([
        'Pat Plain',
      ]);
      expect(
        (await list('?ministryId=none&access=owner')).items.map((i) => i.name),
      ).toEqual(['Ada Admin']);
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const { body } = await list(
          `?ministryId=none&limit=4${cursor ? `&cursor=${cursor}` : ''}`,
        );
        seen.push(...names(body.items));
        expect(body.counts.withoutMinistry).toBe(6);
        cursor = body.nextCursor;
      } while (cursor);
      expect(seen).toEqual(NO_MINISTRY);
    });

    it('matches nobody with a leader/volunteer filter', async () => {
      signIn('admin');
      for (const q of [
        '?ministryId=none&access=leader',
        '?ministryId=none&access=volunteer',
      ]) {
        const { res, items } = await list(q);
        expect(res.statusCode, q).toBe(200);
        expect(items, q).toEqual([]);
      }
    });

    it('leaves a leader scoped to led Ministries, where nobody is without one', async () => {
      signIn('wl');
      const { res, items, body } = await list('?ministryId=none');
      expect(res.statusCode).toBe(200);
      expect(items).toEqual([]);
      expect(body.counts.withoutMinistry).toBe(0);
      expect(names((await list()).items)).not.toContain('Pat Plain');
    });

    it('refuses the removed withoutMinistry flag with 422', async () => {
      signIn('admin');
      for (const q of [
        '?withoutMinistry=true',
        '?withoutMinistry=false',
        `?withoutMinistry=true&ministryId=${kidsId}`,
      ]) {
        const { res, body } = await list(q);
        expect(res.statusCode, q).toBe(422);
        expect(body.error, q).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('the Access Role filters', () => {
    beforeEach(async () => {
      // Ada is the Owner: the first admin of an empty Church.
      await person({
        key: 'adm2',
        name: 'Abe Second',
        access: 'admin',
        serves: { [worshipId]: 'volunteer' },
      });
      await person({
        key: 'fin',
        name: 'Fay Finance',
        serves: { [worshipId]: 'volunteer' },
      });
      await person({ key: 'adm3', name: 'Al Third', access: 'admin' });
      for (const userId of ['adm2', 'fin']) {
        await grantChurchRole({
          db,
          churchId: CHURCH_A,
          userId,
          role: 'finance',
        });
      }
      // Left over: Church B's Finance for somebody with no Church B membership.
      await grantChurchRole({
        db,
        churchId: CHURCH_B,
        userId: 'plain',
        role: 'finance',
      });
    });

    const pagedNames = async (query: string) => {
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const { res, body } = await list(
          `?limit=1&${query}${cursor ? `&cursor=${cursor}` : ''}`,
        );
        expect(res.statusCode, query).toBe(200);
        seen.push(...names(body.items));
        cursor = body.nextCursor;
      } while (cursor);
      return seen;
    };

    it("counts the Church's own Finance grants", async () => {
      signIn('admin');
      // Left over above: Church B's grant for somebody outside Church B.
      expect((await list('?limit=1')).body.counts.finance).toBe(2);
    });

    it('answers each of the five filters across pages', async () => {
      signIn('admin');
      expect(await pagedNames('access=owner')).toEqual(['Ada Admin']);
      expect(await pagedNames('access=admin')).toEqual([
        'Abe Second',
        'Al Third',
      ]);
      expect(await pagedNames('access=finance')).toEqual([
        'Abe Second',
        'Fay Finance',
      ]);
      expect(await pagedNames('access=leader')).toEqual([
        'Mia Both',
        'Walt Mixed',
        'Wes Leader',
      ]);
      expect(await pagedNames('access=volunteer')).toEqual([
        'Abe Second',
        'Fay Finance',
        'Kai Kids',
        'Sam Shared',
        'Walt Mixed',
      ]);
    });

    it('combines the Church-wide filters with the search and the Ministry', async () => {
      signIn('admin');
      expect(await pagedNames('access=finance&search=fay')).toEqual([
        'Fay Finance',
      ]);
      expect(await pagedNames(`access=admin&ministryId=${worshipId}`)).toEqual([
        'Abe Second',
      ]);
      expect(await pagedNames(`access=finance&ministryId=${kidsId}`)).toEqual(
        [],
      );
      expect(await pagedNames('access=owner&ministryId=none')).toEqual([
        'Ada Admin',
      ]);
      expect(await pagedNames('access=admin&ministryId=none')).toEqual([
        'Al Third',
      ]);
    });

    it('never lists, counts or badges the Owner as Administrador', async () => {
      signIn('admin');
      const { items, body } = await list();
      const badges = (name: string) => {
        const row = items.find((i) => i.name === name);
        return row && [row.isOwner, row.isAdmin, row.isFinance];
      };
      expect(badges('Ada Admin')).toEqual([true, false, false]);
      expect(badges('Abe Second')).toEqual([false, true, true]);
      expect(badges('Al Third')).toEqual([false, true, false]);
      expect(badges('Fay Finance')).toEqual([false, false, true]);
      expect(badges('Wes Leader')).toEqual([false, false, false]);
      expect(body.counts.admins).toBe(2);
    });

    it('ignores a Finance grant with no membership behind it', async () => {
      signIn('admin');
      const { items } = await list('?search=pat');
      expect(items.map((i) => [i.name, i.isFinance])).toEqual([
        ['Pat Plain', false],
      ]);
      expect(await pagedNames('access=finance&search=pat')).toEqual([]);
    });

    it('shows a leader the same badges', async () => {
      signIn('wl');
      const { items } = await list();
      expect(
        items
          .filter((i) => i.isAdmin || i.isFinance || i.isOwner)
          .map((i) => [i.name, i.isOwner, i.isAdmin, i.isFinance]),
      ).toEqual([
        ['Abe Second', false, true, true],
        ['Fay Finance', false, false, true],
      ]);
      expect(await pagedNames('access=finance')).toEqual([
        'Abe Second',
        'Fay Finance',
      ]);
    });
  });

  it('keeps Church B data out', async () => {
    signIn('admin');
    const { body } = await list();
    expect(JSON.stringify(body)).not.toContain('B Band');
  });
});

describe('GET /people/{memberId}', () => {
  const member = (key: string, church = CHURCH_A) =>
    `m-${key}-${church.slice(0, 2)}`;
  const get = async (id: string) => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${id}`,
    });
    return { res, body: res.json() };
  };

  beforeEach(async () => {
    const live = await buildRole({
      db,
      churchId: CHURCH_A,
      ministryId: worshipId,
      name: 'Singer',
    });
    const old = await buildRole({
      db,
      churchId: CHURCH_A,
      ministryId: worshipId,
      name: 'Drummer',
    });
    await db
      .update(role)
      .set({ archivedAt: new Date() })
      .where(eq(role.id, old.id));
    const [membership] = await db
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(
        and(
          eq(volunteer.userId, 'shared'),
          eq(ministryMembership.ministryId, worshipId),
        ),
      );
    for (const roleId of [live.id, old.id]) {
      await buildRoleQualification({
        db,
        churchId: CHURCH_A,
        ministryMembershipId: membership?.id ?? '',
        roleId,
      });
    }
  });

  it('shows an admin every active card, held Roles with the archived marker, and Church access', async () => {
    signIn('admin');
    const { res, body } = await get(member('shared'));
    expect(res.statusCode).toBe(200);
    expect(body).toMatchObject({
      id: member('shared'),
      name: 'Sam Shared',
      email: 'shared@people.test',
      addableMinistries: [{ id: ushersId, name: 'Ushers' }],
      volunteersInAnotherChurch: false,
      churchAccess: {
        accessLevel: 'member',
        isOwner: false,
        canGiveRoles: true,
      },
    });
    expect(
      body.ministries.map((m: { ministryName: string }) => m.ministryName),
    ).toEqual(['Kids', 'Worship']);
    expect(body.ministries[1].roles).toEqual([
      expect.objectContaining({ name: 'Drummer', archived: true }),
      expect.objectContaining({ name: 'Singer', archived: false }),
    ]);
  });

  it('lets an admin inspect a Ministry-less admin and says they are the Owner', async () => {
    signIn('admin');
    const { res, body } = await get(member('admin'));
    expect(res.statusCode).toBe(200);
    expect(body.ministries).toEqual([]);
    expect(body.churchAccess).toEqual({
      accessLevel: 'admin',
      isOwner: true,
      isSelf: true,
      canGiveRoles: true,
      roles: [{ role: 'owner', since: expect.any(String), canTakeAway: false }],
      givableRoles: [],
      ownershipTransfer: { pending: null, start: null },
    });
  });

  it('flags the cards where the person is the Ministry’s only leader', async () => {
    signIn('admin');
    const leader = await get(member('ml'));
    expect(
      leader.body.ministries.map(
        (card: { ministryName: string; isLastLeader: boolean }) => [
          card.ministryName,
          card.isLastLeader,
        ],
      ),
    ).toEqual([
      ['Kids', true],
      ['Worship', false],
    ]);
    const volunteerCard = (await get(member('kidsvol'))).body.ministries[0];
    expect(volunteerCard).toMatchObject({
      ministryName: 'Kids',
      isLastLeader: false,
    });
  });

  it('omits ended, retired and archived-Ministry memberships', async () => {
    signIn('admin');
    for (const key of ['ended', 'retired', 'archived']) {
      const { res, body } = await get(member(key));
      expect(res.statusCode).toBe(200);
      expect(body.ministries, key).toEqual([]);
    }
  });

  it('shows a leader only led cards, no Church access and no trace of unseen Ministries', async () => {
    signIn('wl');
    const { res, body } = await get(member('shared'));
    expect(res.statusCode).toBe(200);
    expect(body.ministries).toHaveLength(1);
    expect(body.ministries[0].ministryName).toBe('Worship');
    expect(body).not.toHaveProperty('churchAccess');
    expect(JSON.stringify(body)).not.toContain('Kids');
  });

  it('answers missing, cross-Church and out-of-scope ids with the same 404', async () => {
    signIn('wl');
    const bodies = [];
    for (const id of [
      member('kidsvol'),
      member('plain'),
      'nope',
      member('both', CHURCH_B),
    ]) {
      const { res, body } = await get(id);
      expect(res.statusCode, id).toBe(404);
      expect(body.error).toBe('NOT_FOUND');
      bodies.push(body);
    }
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    signIn('admin');
    expect((await get(member('both', CHURCH_B))).res.statusCode).toBe(404);
  });

  it('offers an admin every active Ministry the person is not in, by name, ended ones included', async () => {
    signIn('admin');
    const plain = await get(member('plain'));
    expect(plain.body.addableMinistries).toEqual([
      { id: kidsId, name: 'Kids' },
      { id: ushersId, name: 'Ushers' },
      { id: worshipId, name: 'Worship' },
    ]);
    const ended = await get(member('ended'));
    expect(ended.body.addableMinistries).toEqual([
      { id: kidsId, name: 'Kids' },
      { id: ushersId, name: 'Ushers' },
      { id: worshipId, name: 'Worship' },
    ]);
  });

  it('offers a leader only the led Ministries the person is not in', async () => {
    signIn('ml');
    const kidsOnly = await get(member('kidsvol'));
    expect(kidsOnly.body.addableMinistries).toEqual([
      { id: worshipId, name: 'Worship' },
    ]);
    const inBoth = await get(member('shared'));
    expect(inBoth.body.addableMinistries).toEqual([]);
    signIn('wlkv');
    // Volunteers in Kids, leads only Worship: Kids is never offered.
    expect((await get(member('kidsvol'))).res.statusCode).toBe(404);
    expect((await get(member('shared'))).body.addableMinistries).toEqual([]);
  });

  it('flags someone who volunteers in another Church without naming it', async () => {
    signIn('admin');
    const { res, body } = await get(member('both'));
    expect(res.statusCode).toBe(200);
    expect(body.volunteersInAnotherChurch).toBe(true);
    const text = JSON.stringify(body);
    expect(text).not.toContain('B Band');
    expect(text).not.toContain(CHURCH_B);
    expect(text).not.toContain('ppl-b');
    expect((await get(member('retired'))).body.volunteersInAnotherChurch).toBe(
      false,
    );
  });

  it('refuses a volunteer, plain member and anonymous caller', async () => {
    for (const key of ['shared', 'plain']) {
      signIn(key);
      expect((await get(member('wl'))).res.statusCode).toBe(403);
    }
    mockGetSession.mockResolvedValue(null as never);
    expect((await get(member('wl'))).res.statusCode).toBe(401);
  });
});
