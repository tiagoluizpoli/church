import { grantChurchAdmin, grantChurchRole, user } from '@church/db';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { PeopleController } from '@/modules/core/api/controllers/people-controller';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import {
  buildChurch,
  buildChurchMembership,
  buildNewChurchMemberships,
} from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildMinistryMemberships,
  buildVolunteers,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  schedulingTestPool,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { compareStatementCounts } from '@/tests/test-support/statement-count';

// The integration database is this worktree's own, never the shared one.
vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));
const getSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const db = schedulingTestDb;
const CHURCH = '71111111-1111-4111-8111-111111111111';
const OTHER_CHURCHES = [
  '72222222-2222-4222-8222-222222222222',
  '73333333-3333-4333-8333-333333333333',
];
const OWNER = 'size-owner';
const PEOPLE = 500;
const FILTERS = ['owner', 'admin', 'finance', 'leader', 'volunteer'];

let app: FastifyTypedInstance;
const ministryIds: Record<string, string> = {};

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
  const people = { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 };
  const controller = new PeopleController({
    sessionGateway: testSessionGateway(),
    peopleListManager: new DbPeopleListManager({
      peopleListRepository: new DrizzlePeopleListRepository({ db }),
      authorityManager,
      ownershipTransferManager: testOwnershipTransferManager({
        db,
        authorityManager,
      }),
      config: { people },
      grantableRoles: ['admin', 'finance'],
    }),
    churchAccessManager: {} as never,
    ownershipTransferManager: {} as never,
    ministryMembershipManager: {} as never,
    activeChurchResolver: {
      resolve: async () => ({
        status: 'resolved',
        churchId: CHURCH,
        volunteerId: null,
        autoSelected: false,
      }),
    } as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: { people },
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

  await resetSchedulingPhase3Db();
  for (const [index, id] of [CHURCH, ...OTHER_CHURCHES].entries()) {
    await buildChurch({
      db,
      id,
      name: `Size ${index}`,
      slug: `size-${index}`,
      timezone: 'UTC',
    });
    const ministry = await buildMinistry({ db, churchId: id, name: 'Band' });
    ministryIds[id] = ministry.id;
  }
  await buildUser({ db, id: OWNER, name: 'Owner', email: 'owner@size.test' });
  await buildChurchMembership({
    db,
    churchId: CHURCH,
    userId: OWNER,
    accessLevel: 'admin',
  });
  // A few of each kind, so no filter's page is empty before the growth either.
  await addPeople({ churchId: CHURCH, count: 10, tag: 'seed' });
  getSession.mockResolvedValue({
    user: { id: OWNER },
    session: { activeOrganizationId: null },
  } as never);
});

afterAll(async () => {
  await app.close();
});

interface AddPeopleInput {
  churchId: string;
  count: number;
  tag: string;
}

/** Members of a Church: every 10th an Admin, every 7th Finance, every other one serving, every 5th of those leading. */
async function addPeople({ churchId, count, tag }: AddPeopleInput) {
  const ids = Array.from(
    { length: count },
    (_, n) => `${tag}-${churchId.slice(0, 2)}-${String(n).padStart(3, '0')}`,
  );
  await db.insert(user).values(
    ids.map((id) => ({
      id,
      name: `Person ${id}`,
      email: `${id}@size.test`,
      emailVerified: true,
    })),
  );
  await buildNewChurchMemberships({
    db,
    churchId,
    accessLevel: 'member',
    memberships: ids.map((userId) => ({ userId, id: `m-${userId}` })),
  });
  for (const [n, userId] of ids.entries()) {
    if (n % 10 === 0) await grantChurchAdmin({ db, churchId, userId });
    if (n % 7 === 0) {
      await grantChurchRole({ db, churchId, userId, role: 'finance' });
    }
  }
  const volunteers = await buildVolunteers({
    db,
    churchId,
    volunteers: ids.filter((_, n) => n % 2 === 0).map((userId) => ({ userId })),
  });
  const ministryId = ministryIds[churchId] ?? '';
  await buildMinistryMemberships({
    db,
    churchId,
    memberships: volunteers.map((profile, n) => ({
      volunteerId: profile.id,
      ministryId,
      ministryAccessLevel: n % 5 === 0 ? 'leader' : 'volunteer',
      roleIds: [],
    })),
  });
}

interface CapturedQuery {
  text: string;
  values: unknown[];
}

/** The statements one request runs, with their parameters. */
async function captureQueries(url: string): Promise<CapturedQuery[]> {
  const spy = vi.spyOn(pg.Client.prototype, 'query');
  try {
    await app.inject({ method: 'GET', url });
    return spy.mock.calls.map(([config, values]) =>
      typeof config === 'string'
        ? { text: config, values: (values as unknown[]) ?? [] }
        : {
            text: (config as CapturedQuery).text,
            values: (config as CapturedQuery).values ?? [],
          },
    );
  } finally {
    spy.mockRestore();
  }
}

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  Plans?: PlanNode[];
}

const planNodes = (node: PlanNode): PlanNode[] => [
  node,
  ...(node.Plans ?? []).flatMap(planNodes),
];

describe('the People list among hundreds of people', () => {
  it('pages each filter with the same statements and reads grants by index', async () => {
    const url = (access?: string) =>
      `/api/v1/people${access ? `?access=${access}` : ''}`;
    const requests = [undefined, ...FILTERS].map((access) => ({
      method: 'GET' as const,
      url: url(access),
    }));
    const { small, large } = await compareStatementCounts({
      app,
      requests,
      grow: async () => {
        for (const churchId of [CHURCH, ...OTHER_CHURCHES]) {
          await addPeople({ churchId, count: PEOPLE, tag: 'size' });
        }
        await schedulingTestPool.query('ANALYZE');
      },
    });

    const today = small[0]?.statements;
    expect(today).toBeGreaterThan(0);
    for (const [index, counted] of [...small, ...large].entries()) {
      expect(counted.response.statusCode, `request ${index}`).toBe(200);
      expect(counted.statements, `request ${index}`).toBe(today);
    }
    // Every 10th is an Admin; the Church already has its Owner.
    expect(large[0]?.response.json().counts.admins).toBe(1 + PEOPLE / 10);
    expect(large[2]?.response.json().items).toHaveLength(20);

    for (const access of FILTERS) {
      const page = (await captureQueries(url(access))).find(
        ({ text }) =>
          // The page itself: ordered by name, then id, in the C collation.
          text.includes('COLLATE "C"') && text.includes('limit $'),
      );
      expect(page, access).toBeDefined();
      const { rows } = await schedulingTestPool.query(
        `EXPLAIN (FORMAT JSON) ${page?.text}`,
        page?.values,
      );
      const grants = planNodes(rows[0]['QUERY PLAN'][0].Plan).filter(
        (node) =>
          node['Relation Name'] === 'access_grant' ||
          node['Index Name']?.startsWith('access_grant'),
      );
      expect(grants.length, access).toBeGreaterThan(0);
      expect(
        grants.map((node) => node['Node Type']),
        access,
      ).not.toContain('Seq Scan');
    }
  });
});
