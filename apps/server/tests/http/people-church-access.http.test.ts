import {
  accessGrant,
  identityAudit,
  member,
  ministryMembership,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq, isNull, sql } from 'drizzle-orm';
import pg from 'pg';
import {
  afterAll,
  afterEach,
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
import { DbChurchAccessManager } from '@/modules/core/application/db-church-access-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const activeChurchResolver = { resolve: vi.fn() };

const db = schedulingTestDb;
const CHURCH_A = '93333333-3333-4333-8333-333333333333';
const CHURCH_B = '94444444-4444-4444-8444-444444444444';
const NOW = '2026-11-03T12:00:00.000Z';
/** Each request names its own signed-in User, so overlapping requests are independently authenticated. */
const USER_HEADER = 'x-test-user';

let app: FastifyTypedInstance;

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
  // Real managers, repositories, AuthorityService and PostgreSQL; only session and Active Church are seams.
  const controller = new PeopleController({
    sessionGateway: testSessionGateway(),
    peopleListManager: new DbPeopleListManager({
      peopleListRepository: new DrizzlePeopleListRepository({ db }),
      authorityManager,
      config: {
        people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
      },
    }),
    churchAccessManager: new DbChurchAccessManager({
      authorityManager,
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    }),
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
  church?: string;
  access?: 'owner' | 'admin' | 'member';
  leads?: string;
}

const memberId = (key: string, church = CHURCH_A) =>
  `m-${key}-${church.slice(0, 2)}`;

async function person({
  key,
  church = CHURCH_A,
  access = 'member',
  leads,
}: PersonInput) {
  await buildUser({
    db,
    id: key,
    name: key,
    email: `${key}@access.test`,
  }).catch(() => undefined);
  await buildChurchMembership({
    db,
    id: memberId(key, church),
    churchId: church,
    userId: key,
    accessLevel: 'member',
  });
  // Granted directly: built as an admin, a Church's first one is its Owner,
  // whose access nobody changes.
  if (access !== 'member') {
    await db
      .insert(accessGrant)
      .values({ churchId: church, userId: key, role: access });
  }
  if (!leads) return;
  const volunteer = await buildVolunteer({ db, churchId: church, userId: key });
  await buildMinistryMembership({
    db,
    churchId: church,
    volunteerId: volunteer.id,
    ministryId: leads,
    ministryAccessLevel: 'leader',
    status: 'active',
    roleIds: [],
  });
}

let worshipId: string;

beforeEach(async () => {
  vi.resetAllMocks();
  setTestClock({ instant: parseInstant({ value: NOW }) });
  mockGetSession.mockImplementation((async ({
    headers,
  }: {
    headers: Headers;
  }) => {
    const id = headers.get(USER_HEADER);
    return id
      ? { user: { id }, session: { activeOrganizationId: null } }
      : null;
  }) as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: CHURCH_A,
    volunteerId: null,
    autoSelected: false,
  });
  await resetSchedulingPhase3Db();
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'A',
    slug: 'acc-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'B',
    slug: 'acc-b',
    timezone: 'UTC',
  });
  worshipId = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Worship' }))
    .id;
  await person({ key: 'ada', access: 'admin' }); // no Volunteer profile
  await person({ key: 'ben', access: 'admin', leads: worshipId });
  await person({ key: 'pat' });
  await person({ key: 'wes', leads: worshipId });
  // A member of both Churches; an admin only in B.
  await person({ key: 'pat', church: CHURCH_B, access: 'admin' });
});

afterEach(() => {
  resetClock();
});

interface ChangeInput {
  as?: string;
  target: string;
  accessLevel: unknown;
  locale?: string;
}

function change({ as, target, accessLevel, locale }: ChangeInput) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/people/${target}/church-access`,
    headers: as ? { [USER_HEADER]: as } : {},
    cookies: locale ? { [testLocale.localeCookieName]: locale } : {},
    payload: { accessLevel },
  });
}

async function roleOf(id: string) {
  const [row] = await db
    .select({ role: storedChurchRole })
    .from(member)
    .where(eq(member.id, id));
  return row?.role;
}

const audits = () => db.select().from(identityAudit);

/** Who holds a Church-wide grant of this Church, as stored: `ada admin`. */
async function adminsOf(churchId: string) {
  const grants = await db
    .select()
    .from(accessGrant)
    .where(
      and(eq(accessGrant.churchId, churchId), isNull(accessGrant.ministryId)),
    );
  return grants.map(({ userId, role }) => `${userId} ${role}`).toSorted();
}

async function restoreAdmins(held: string[]) {
  await db
    .delete(accessGrant)
    .where(
      and(eq(accessGrant.churchId, CHURCH_A), isNull(accessGrant.ministryId)),
    );
  await db.insert(accessGrant).values(
    held.map((entry) => {
      const [userId = '', role = ''] = entry.split(' ');
      return { churchId: CHURCH_A, userId, role };
    }),
  );
}

describe('PATCH /people/:memberId/church-access', () => {
  it('promotes a member and records one complete audit at the server clock', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('pat'),
      accessLevel: 'admin',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('pat'),
      accessLevel: 'admin',
      changed: true,
    });
    expect(await roleOf(memberId('pat'))).toBe('admin');
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'pat',
      action: 'church_access_changed',
      ministryInvitationId: null,
      reason: null,
      details: {
        churchMembershipId: memberId('pat'),
        before: 'member',
        after: 'admin',
      },
      timestamp: new Date(NOW),
    });
    expect(rows[0]?.correlationId).toEqual(expect.any(String));
    expect(rows[0]?.correlationId.length).toBeGreaterThan(0);
  });

  it('demotes an admin while another remains, leaving Ministry participation intact', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('ben'),
      accessLevel: 'member',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('ben'),
      accessLevel: 'member',
      changed: true,
    });
    expect(await roleOf(memberId('ben'))).toBe('member');
    const memberships = await db
      .select({
        level: storedMinistryLevel,
        status: ministryMembership.status,
      })
      .from(ministryMembership)
      .where(eq(ministryMembership.ministryId, worshipId));
    expect(memberships).toHaveLength(2);
    expect(memberships.every((row) => row.status === 'active')).toBe(true);
    expect(memberships.every((row) => row.level === 'leader')).toBe(true);
    expect(await audits()).toMatchObject([
      {
        actorId: 'ada',
        subjectId: 'ben',
        details: { before: 'admin', after: 'member' },
      },
    ]);
  });

  it('treats the current level as a no-op without an audit', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('ben'),
      accessLevel: 'admin',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('ben'),
      accessLevel: 'admin',
      changed: false,
    });
    expect(await audits()).toEqual([]);
  });

  it('lets an admin remove their own access while another admin remains, and refuses their next privileged request', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('ada'),
      accessLevel: 'member',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ changed: true });
    expect(await audits()).toMatchObject([
      { actorId: 'ada', subjectId: 'ada' },
    ]);
    const again = await change({
      as: 'ada',
      target: memberId('pat'),
      accessLevel: 'admin',
    });
    expect(again.statusCode).toBe(403);
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${memberId('pat')}`,
      headers: { [USER_HEADER]: 'ada' },
    });
    expect(detail.statusCode).toBe(403);
    expect(await roleOf(memberId('pat'))).toBe('member');
  });

  it('keeps a self-demoted leader on their Ministry scope only', async () => {
    await change({ as: 'ben', target: memberId('ben'), accessLevel: 'member' });

    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${memberId('wes')}`,
      headers: { [USER_HEADER]: 'ben' },
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().churchAccess).toBeUndefined();
    expect(detail.json().canChangeChurchAccess).toBe(false);
  });

  it('refuses a non-admin with 403 before looking up the target', async () => {
    for (const target of [memberId('pat'), 'no-such-member']) {
      const res = await change({ as: 'wes', target, accessLevel: 'admin' });
      expect(res.statusCode, target).toBe(403);
      expect(res.json()).toEqual({
        error: 'FORBIDDEN',
        message: m.error_forbidden({}, { locale: testLocale.defaultLocale }),
      });
    }
    expect(await roleOf(memberId('pat'))).toBe('member');
  });

  it('refuses an unauthenticated request with 401', async () => {
    const res = await change({ target: memberId('pat'), accessLevel: 'admin' });
    expect(res.statusCode).toBe(401);
  });

  it('answers 404 for a missing or other-Church member and leaves the other Church untouched', async () => {
    for (const target of ['no-such-member', memberId('pat', CHURCH_B)]) {
      const res = await change({ as: 'ada', target, accessLevel: 'member' });
      expect(res.statusCode, target).toBe(404);
      expect(res.json().error).toBe('NOT_FOUND');
    }
    await change({ as: 'ada', target: memberId('pat'), accessLevel: 'admin' });
    await change({ as: 'ada', target: memberId('pat'), accessLevel: 'member' });
    expect(await roleOf(memberId('pat', CHURCH_B))).toBe('admin');
    expect(await audits()).toHaveLength(2);
  });

  it('rejects an access level other than member or admin', async () => {
    for (const accessLevel of ['owner', '', undefined]) {
      const res = await change({
        as: 'ada',
        target: memberId('pat'),
        accessLevel,
      });
      expect(res.statusCode, String(accessLevel)).toBe(422);
      expect(res.json().error).toBe('VALIDATION_ERROR');
    }
    expect(await audits()).toEqual([]);
  });

  it('rolls the access change back when the audit cannot be written', async () => {
    await db.execute(sql`
      CREATE OR REPLACE FUNCTION test_fail_church_access_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$
    `);
    await db.execute(sql`
      CREATE TRIGGER test_fail_church_access_audit BEFORE INSERT ON identity_audit
      FOR EACH ROW WHEN (NEW.action = 'church_access_changed')
      EXECUTE FUNCTION test_fail_church_access_audit()
    `);
    try {
      const res = await change({
        as: 'ada',
        target: memberId('pat'),
        accessLevel: 'admin',
      });
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      await db.execute(
        sql`DROP TRIGGER test_fail_church_access_audit ON identity_audit`,
      );
      await db.execute(sql`DROP FUNCTION test_fail_church_access_audit()`);
    }
    expect(await roleOf(memberId('pat'))).toBe('member');
    expect(await audits()).toEqual([]);
  });

  it("marks the caller's own Church access so the UI can warn before self-demotion", async () => {
    const detail = (target: string) =>
      app.inject({
        method: 'GET',
        url: `/api/v1/people/${target}`,
        headers: { [USER_HEADER]: 'ada' },
      });

    expect((await detail(memberId('ada'))).json().churchAccess).toEqual({
      accessLevel: 'admin',
      isOwner: false,
      isSelf: true,
    });
    expect((await detail(memberId('ben'))).json().churchAccess.isSelf).toBe(
      false,
    );
  });

  describe('the Owner', () => {
    beforeEach(() => person({ key: 'olga', access: 'owner' }));

    it.each([
      ['an Admin', 'ada'],
      ['the Owner', 'olga'],
    ])('is never lowered by %s: 409, nothing written', async (_, as) => {
      const res = await change({
        as,
        target: memberId('olga'),
        accessLevel: 'member',
        locale: 'en',
      });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({
        error: 'CHURCH_OWNER_ROLE_FIXED',
        message: m.error_church_owner_role_fixed({}, { locale: 'en' }),
      });
      expect(await roleOf(memberId('olga'))).toBe('owner');
      expect(await audits()).toEqual([]);
    });

    it('is told so alone in the Church too', async () => {
      await db.delete(accessGrant).where(eq(accessGrant.role, 'admin'));
      const res = await change({
        as: 'olga',
        target: memberId('olga'),
        accessLevel: 'member',
      });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({
        error: 'CHURCH_OWNER_ROLE_FIXED',
        message: m.error_church_owner_role_fixed(
          {},
          { locale: testLocale.defaultLocale },
        ),
      });
    });

    it('reads as an admin, so making them one changes nothing', async () => {
      const res = await change({
        as: 'ada',
        target: memberId('olga'),
        accessLevel: 'admin',
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        memberId: memberId('olga'),
        accessLevel: 'admin',
        changed: false,
      });
      expect(await roleOf(memberId('olga'))).toBe('owner');
    });

    it('makes and unmakes an Admin, who never becomes Owner', async () => {
      for (const [accessLevel, stored] of [
        ['admin', 'admin'],
        ['member', 'member'],
      ] as const) {
        const res = await change({
          as: 'olga',
          target: memberId('pat'),
          accessLevel,
        });
        expect(res.statusCode).toBe(200);
        expect(await roleOf(memberId('pat'))).toBe(stored);
      }
    });

    it.each([
      ['the Owner', 'olga'],
      ['themselves', 'ada'],
    ])('stays when the only Admin is lowered by %s', async (_, as) => {
      await change({
        as: 'olga',
        target: memberId('ben'),
        accessLevel: 'member',
      });
      expect(await adminsOf(CHURCH_A)).toEqual(['ada admin', 'olga owner']);

      const res = await change({
        as,
        target: memberId('ada'),
        accessLevel: 'member',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        memberId: memberId('ada'),
        accessLevel: 'member',
        changed: true,
      });
      expect(await adminsOf(CHURCH_A)).toEqual(['olga owner']);
      expect(await audits()).toHaveLength(2);
    });

    // Every request from every state these requests can reach, so it holds
    // after any sequence of them.
    it('is the one Owner after any sequence of changes', async () => {
      const people = ['olga', 'ada', 'pat'];
      const reached = [['ada admin', 'olga owner']];
      const seen = new Set(reached.map(String));
      for (const state of reached) {
        for (const as of people) {
          for (const target of people) {
            for (const accessLevel of ['admin', 'member']) {
              await restoreAdmins(state);
              await change({ as, target: memberId(target), accessLevel });

              const after = await adminsOf(CHURCH_A);
              expect(
                after.filter((held) => held.endsWith(' owner')),
                `${as} makes ${target} ${accessLevel} from ${state}`,
              ).toEqual(['olga owner']);
              if (seen.has(String(after))) continue;
              seen.add(String(after));
              reached.push(after);
            }
          }
        }
      }
      // Neither, either or both of the others are Admin.
      expect([...seen].toSorted()).toEqual([
        'ada admin,olga owner',
        'ada admin,olga owner,pat admin',
        'olga owner',
        'olga owner,pat admin',
      ]);
    });

    it('is named as Owner only to those who see the Church access of a person', async () => {
      const detail = async (as: string, target: string) =>
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/people/${target}`,
            headers: { [USER_HEADER]: as },
          })
        ).json();
      await buildMinistryMembership({
        db,
        churchId: CHURCH_A,
        volunteerId: (
          await buildVolunteer({ db, churchId: CHURCH_A, userId: 'olga' })
        ).id,
        ministryId: worshipId,
        ministryAccessLevel: 'volunteer',
        status: 'active',
        roleIds: [],
      });

      for (const as of ['olga', 'ada']) {
        const owner = await detail(as, memberId('olga'));
        expect(owner.churchAccess).toEqual({
          accessLevel: 'admin',
          isOwner: true,
          isSelf: as === 'olga',
        });
        const admin = await detail(as, memberId('ben'));
        expect(admin.churchAccess.isOwner).toBe(false);
      }
      // A leader opens the same person and reads nothing of it.
      const seenByLeader = await detail('wes', memberId('olga'));
      expect(seenByLeader.name).toBe('olga');
      expect(seenByLeader).not.toHaveProperty('churchAccess');
      expect(JSON.stringify(seenByLeader)).not.toMatch(/owner/i);
    });

    it('says nothing of the Owner to somebody who may not grant roles', async () => {
      const res = await change({
        as: 'wes',
        target: memberId('olga'),
        accessLevel: 'member',
      });
      expect(res.statusCode).toBe(403);
    });
  });

  describe('when requests race', () => {
    /**
     * Holds the Church row lock from outside the app until both requests wait
     * on it, so their overlap is guaranteed rather than left to timing.
     */
    async function race(requests: ChangeInput[]) {
      const holder = new pg.Client({
        connectionString: getIntegrationDatabaseUrl(),
      });
      await holder.connect();
      try {
        await holder.query('BEGIN');
        await holder.query(
          'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
          [CHURCH_A],
        );
        // inject() dispatches only once awaited; start every request now.
        const pending = requests.map((request) =>
          change(request).then((res) => res),
        );
        await waitForLockWaiters({ holder, count: requests.length });
        await holder.query('COMMIT');
        return await Promise.all(pending);
      } finally {
        await holder.end();
      }
    }

    interface WaitForLockWaitersInput {
      holder: pg.Client;
      count: number;
    }

    async function waitForLockWaiters({
      holder,
      count,
    }: WaitForLockWaitersInput) {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        // The holder is inside a transaction, which would otherwise see one frozen activity snapshot.
        await holder.query('SELECT pg_stat_clear_snapshot()');
        const { rows } = await holder.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query ILIKE '%from "church"%for no key update%'`,
        );
        if (rows[0].waiting >= count) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error(`fewer than ${count} requests reached the Church lock`);
    }

    const adminCount = async () =>
      (await db.select().from(accessGrant)).filter(
        (row) => row.churchId === CHURCH_A && row.role === 'admin',
      ).length;

    it('lowers both Admins who lower themselves at once, and the Owner stays', async () => {
      await person({ key: 'olga', access: 'owner' });
      const responses = await race([
        { as: 'ada', target: memberId('ada'), accessLevel: 'member' },
        { as: 'ben', target: memberId('ben'), accessLevel: 'member' },
      ]);

      expect(responses.map((res) => res.statusCode)).toEqual([200, 200]);
      expect(await adminsOf(CHURCH_A)).toEqual(['olga owner']);
      expect(await audits()).toHaveLength(2);
    });

    it('refuses the waiting request of an admin the winner demoted', async () => {
      const responses = await race([
        { as: 'ada', target: memberId('ben'), accessLevel: 'member' },
        { as: 'ben', target: memberId('ada'), accessLevel: 'member' },
      ]);

      expect(responses.map((res) => res.statusCode).sort()).toEqual([200, 403]);
      expect(await adminCount()).toBe(1);
      const [audit] = await audits();
      const winner = responses.find((res) => res.statusCode === 200);
      // The loser was demoted by the winner and could not act afterwards.
      expect(audit?.subjectId).not.toBe(audit?.actorId);
      expect(winner?.json().changed).toBe(true);
    });

    it('stops a demoted actor queued behind its own demotion from promoting anyone', async () => {
      const responses = await race([
        { as: 'ada', target: memberId('ben'), accessLevel: 'member' },
        { as: 'ben', target: memberId('pat'), accessLevel: 'admin' },
      ]);

      const byActor = responses.map((res) => res.statusCode);
      // Either order is safe: ben acted before demotion, or was refused after it.
      expect(byActor[0]).toBe(200);
      expect([200, 403]).toContain(byActor[1]);
      expect(await roleOf(memberId('ben'))).toBe('member');
      if (byActor[1] === 403) {
        expect(await roleOf(memberId('pat'))).toBe('member');
      }
    });
  });
});
