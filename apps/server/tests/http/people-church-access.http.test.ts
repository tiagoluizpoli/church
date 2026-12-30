import {
  accessGrant,
  identityAudit,
  member,
  ministryMembership,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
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
import { permissionCatalog } from '@/main/di/permission-catalog';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { CallerCapabilitiesController } from '@/modules/core/api/controllers/caller-capabilities-controller';
import { PeopleController } from '@/modules/core/api/controllers/people-controller';
import { callerCapabilitiesSchema } from '@/modules/core/api/dtos/caller-capabilities.dto';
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
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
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
    permissionCatalog,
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
      ownershipTransferManager: testOwnershipTransferManager({
        db,
        authorityManager,
      }),
      config: {
        people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
      },
      grantableRoles: ['admin', 'finance'],
    }),
    churchAccessManager: new DbChurchAccessManager({
      authorityManager,
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      grantableRoles: ['admin', 'finance'],
    }),
    ownershipTransferManager: {} as never,
    ministryMembershipManager: {} as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: {
      people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
    },
  });
  // Where a Finance-only holder, who opens no person page, learns their own id.
  const capabilities = new CallerCapabilitiesController({
    activeChurchResolver: activeChurchResolver as never,
    sessionGateway: testSessionGateway(),
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    responseSchema: callerCapabilitiesSchema({
      permissions: permissionCatalog.permissions,
    }),
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
      instance.register(capabilities.registerRoutes.bind(capabilities), {
        prefix: capabilities.prefix,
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
  const profile = await buildVolunteer({ db, churchId: church, userId: key });
  await buildMinistryMembership({
    db,
    churchId: church,
    volunteerId: profile.id,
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

interface CallInput {
  as?: string;
  target: string;
  locale?: string;
}

interface RoleCallInput extends CallInput {
  method: 'POST' | 'DELETE';
  payload: object;
}

const headersOf = ({ as, locale }: CallInput) => ({
  headers: as ? { [USER_HEADER]: as } : {},
  cookies: locale ? { [testLocale.localeCookieName]: locale } : {},
});

/** `grantAccessRole` (POST) or `revokeAccessRole` (DELETE). */
function roleCall({ method, payload, ...call }: RoleCallInput) {
  return app.inject({
    method,
    url: `/api/v1/people/${call.target}/access-roles`,
    ...headersOf(call),
    payload,
  });
}

interface GrantInput extends CallInput {
  role: string;
  ministryId?: string | null;
}

const grant = ({ role, ministryId = null, ...call }: GrantInput) =>
  roleCall({ ...call, method: 'POST', payload: { role, ministryId } });

const revoke = ({ role, ministryId = null, ...call }: GrantInput) =>
  roleCall({ ...call, method: 'DELETE', payload: { role, ministryId } });

/** Administrador through the two operations, as the level it leaves. */
function change({ accessLevel, ...call }: ChangeInput) {
  return accessLevel === 'admin'
    ? grant({ ...call, role: 'admin' })
    : revoke({ ...call, role: 'admin' });
}

interface AnswerInput {
  memberId: string;
  accessLevel: 'admin' | 'member';
  changed: boolean;
}

interface AuditInput {
  memberId: string;
  before: 'admin' | 'member';
  after: 'admin' | 'member';
}

const answer = ({ memberId, changed }: AnswerInput) => ({
  memberId,
  role: 'admin',
  ministryId: null,
  changed,
});

/** The audit row's action and details. */
const audit = ({ memberId: churchMembershipId, after }: AuditInput) => ({
  action: after === 'admin' ? 'access_role_granted' : 'access_role_revoked',
  details: { churchMembershipId, role: 'admin', ministryId: null },
});

async function roleOf(id: string) {
  const [row] = await db
    .select({ role: storedChurchRole })
    .from(member)
    .where(eq(member.id, id));
  return row?.role;
}

/**
 * The audit rows as they were written: by the transaction that wrote each,
 * then its command, as `auditsOf` in `church-modules.ts` (a2f5b361b). With no
 * order Postgres returns them in any order. The id makes the order total.
 */
const audits = () =>
  db
    .select()
    .from(identityAudit)
    .orderBy(
      asc(sql`${identityAudit}.xmin::text::bigint`),
      asc(sql`${identityAudit}.cmin::text::bigint`),
      asc(identityAudit.id),
    );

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

describe('POST and DELETE /people/:memberId/access-roles, Administrador', () => {
  it('promotes a member and records one complete audit at the server clock', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('pat'),
      accessLevel: 'admin',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(
      answer({
        memberId: memberId('pat'),
        accessLevel: 'admin',
        changed: true,
      }),
    );
    expect(await roleOf(memberId('pat'))).toBe('admin');
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'pat',
      ministryInvitationId: null,
      reason: null,
      ...audit({ memberId: memberId('pat'), before: 'member', after: 'admin' }),
      timestamp: new Date(NOW),
    });
    expect(rows[0]?.correlationId).toEqual(expect.any(String));
    expect(rows[0]?.correlationId.length).toBeGreaterThan(0);
  });

  it('demotes an admin, leaving Ministry participation intact', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('ben'),
      accessLevel: 'member',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(
      answer({
        memberId: memberId('ben'),
        accessLevel: 'member',
        changed: true,
      }),
    );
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
        ...audit({
          memberId: memberId('ben'),
          before: 'admin',
          after: 'member',
        }),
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
    expect(res.json()).toEqual(
      answer({
        memberId: memberId('ben'),
        accessLevel: 'admin',
        changed: false,
      }),
    );
    expect(await audits()).toEqual([]);
  });

  it('treats removing an access not held as a no-op without an audit', async () => {
    const res = await change({
      as: 'ada',
      target: memberId('pat'),
      accessLevel: 'member',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(
      answer({
        memberId: memberId('pat'),
        accessLevel: 'member',
        changed: false,
      }),
    );
    expect(await audits()).toEqual([]);
  });

  it('lets an admin remove their own access, and refuses their next privileged request', async () => {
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

  // Every Member holds the drop permission: it lets nobody past the first 403
  // on somebody else's page, missing or not.
  it('refuses somebody who may only drop their own with 403 before looking up the target', async () => {
    for (const target of [
      memberId('ben'),
      'no-such-member',
      memberId('pat', CHURCH_B),
    ]) {
      const res = await change({ as: 'wes', target, accessLevel: 'member' });
      expect(res.statusCode, target).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN');
    }
    expect(await roleOf(memberId('ben'))).toBe('admin');
    expect(await audits()).toEqual([]);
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

  it('rejects a role that is no name', async () => {
    for (const role of ['', undefined]) {
      const res = await roleCall({
        as: 'ada',
        target: memberId('pat'),
        method: 'POST',
        payload: { role, ministryId: null },
      });
      expect(res.statusCode, String(role)).toBe(422);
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
      FOR EACH ROW WHEN (NEW.action::text IN ('access_role_granted', 'access_role_revoked'))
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
      canGiveRoles: true,
      // Dropped, never given to yourself.
      roles: [{ role: 'admin', since: expect.any(String), canTakeAway: true }],
      givableRoles: [],
      ownershipTransfer: { pending: null, start: null },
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

    it('is never given Administrador by an Admin: 409, nothing written', async () => {
      const res = await change({
        as: 'ada',
        target: memberId('olga'),
        accessLevel: 'admin',
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe('CHURCH_OWNER_ROLE_FIXED');
      expect(await adminsOf(CHURCH_A)).toEqual([
        'ada admin',
        'ben admin',
        'olga owner',
      ]);
      expect(await audits()).toEqual([]);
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
      expect(res.json()).toEqual(
        answer({
          memberId: memberId('ada'),
          accessLevel: 'member',
          changed: true,
        }),
      );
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
          canGiveRoles: true,
          roles: [
            { role: 'owner', since: expect.any(String), canTakeAway: false },
          ],
          // An Admin gives no Financeiro, and the Owner nothing to themselves.
          givableRoles: [],
          ownershipTransfer: { pending: null, start: null },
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

/** Who holds a Church-wide grant of this Church, as stored, of one role. */
async function holdersOf(role: string) {
  return (await adminsOf(CHURCH_A))
    .filter((held) => held.endsWith(` ${role}`))
    .map((held) => held.split(' ')[0]);
}

describe('giving, taking away and dropping an Access Role', () => {
  beforeEach(async () => {
    await person({ key: 'olga', access: 'owner' });
    // Holds Financeiro and nothing else.
    await person({ key: 'fin' });
    await db
      .insert(accessGrant)
      .values({ churchId: CHURCH_A, userId: 'fin', role: 'finance' });
  });

  describe('Financeiro', () => {
    it('is given and taken away by the Owner, audited each time', async () => {
      const given = await grant({
        as: 'olga',
        target: memberId('pat'),
        role: 'finance',
      });
      expect(given.statusCode).toBe(200);
      expect(given.json()).toEqual({
        memberId: memberId('pat'),
        role: 'finance',
        ministryId: null,
        changed: true,
      });
      expect(await holdersOf('finance')).toEqual(['fin', 'pat']);

      const taken = await revoke({
        as: 'olga',
        target: memberId('pat'),
        role: 'finance',
      });
      expect(taken.statusCode).toBe(200);
      expect(taken.json().changed).toBe(true);
      expect(await holdersOf('finance')).toEqual(['fin']);
      expect(await audits()).toMatchObject([
        {
          actorId: 'olga',
          subjectId: 'pat',
          action: 'access_role_granted',
          details: {
            churchMembershipId: memberId('pat'),
            role: 'finance',
            ministryId: null,
          },
        },
        {
          actorId: 'olga',
          subjectId: 'pat',
          action: 'access_role_revoked',
          details: {
            churchMembershipId: memberId('pat'),
            role: 'finance',
            ministryId: null,
          },
        },
      ]);
    });

    it('is neither given nor taken away by an Admin', async () => {
      for (const call of [grant, revoke]) {
        const res = await call({
          as: 'ada',
          target: memberId('fin'),
          role: 'finance',
        });
        expect(res.statusCode).toBe(403);
        expect(res.json().error).toBe('FORBIDDEN');
      }
      expect(await holdersOf('finance')).toEqual(['fin']);
      expect(await audits()).toEqual([]);
    });

    it('repeated changes nothing and writes no audit', async () => {
      const given = await grant({
        as: 'olga',
        target: memberId('fin'),
        role: 'finance',
      });
      const taken = await revoke({
        as: 'olga',
        target: memberId('pat'),
        role: 'finance',
      });
      for (const res of [given, taken]) {
        expect(res.statusCode).toBe(200);
        expect(res.json().changed).toBe(false);
      }
      expect(await audits()).toEqual([]);
    });
  });

  describe('to yourself', () => {
    it.each([
      ['the Owner', 'admin', 'olga'],
      ['the Owner', 'finance', 'olga'],
      ['an Admin', 'admin', 'ada'],
      ['an Admin', 'finance', 'ada'],
      ['a Leader', 'admin', 'wes'],
      ['a Leader', 'finance', 'wes'],
      ['a Finance holder', 'admin', 'fin'],
      ['a Finance holder', 'finance', 'fin'],
      ['a Member', 'admin', 'pat'],
    ])('refuses %s giving themselves %s', async (_, role, as) => {
      const before = await adminsOf(CHURCH_A);

      const res = await grant({ as, target: memberId(as), role });

      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe('FORBIDDEN');
      expect(await adminsOf(CHURCH_A)).toEqual(before);
      expect(await audits()).toEqual([]);
    });
  });

  describe('dropping your own', () => {
    it.each([
      ['an Admin', 'admin', 'ada'],
      ['a Finance-only holder', 'finance', 'fin'],
    ])('lets %s drop %s', async (_, role, as) => {
      const res = await revoke({ as, target: memberId(as), role });

      expect(res.statusCode).toBe(200);
      expect(res.json().changed).toBe(true);
      expect(await holdersOf(role)).not.toContain(as);
      expect(await audits()).toMatchObject([
        { actorId: as, subjectId: as, action: 'access_role_revoked' },
      ]);
    });

    it("lets a Finance-only holder drop Financeiro by the id their capabilities name, and the Owner's People list loses the badge", async () => {
      const capabilitiesOf = async (as: string) =>
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/caller-capabilities',
            ...headersOf({ as, target: '' }),
          })
        ).json();
      const billing = (answer: { rules: { held: { permission: string }[] } }) =>
        answer.rules.held
          .map(({ permission }) => permission)
          .filter((permission) => permission.startsWith('billing:'));
      const before = await capabilitiesOf('fin');
      expect(before.memberId).toBe(memberId('fin'));
      expect(billing(before).sort()).toEqual([
        'billing:bills.change',
        'billing:bills.view',
      ]);

      const res = await revoke({
        as: 'fin',
        target: before.memberId,
        role: 'finance',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().changed).toBe(true);
      expect(billing(await capabilitiesOf('fin'))).toEqual([]);
      const people = await app.inject({
        method: 'GET',
        url: '/api/v1/people',
        ...headersOf({ as: 'olga', target: '' }),
      });
      expect(
        people
          .json()
          .items.find(({ id }: { id: string }) => id === memberId('fin')),
      ).toMatchObject({ isFinance: false });
    });

    it('never lets the Owner drop Owner', async () => {
      const res = await revoke({
        as: 'olga',
        target: memberId('olga'),
        role: 'owner',
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe('CHURCH_OWNER_ROLE_FIXED');
      expect(await holdersOf('owner')).toEqual(['olga']);
    });

    it("never takes somebody else's role", async () => {
      const res = await revoke({
        as: 'fin',
        target: memberId('ada'),
        role: 'admin',
      });
      expect(res.statusCode).toBe(403);
      expect(await holdersOf('admin')).toContain('ada');
    });
  });

  describe('the Owner role', () => {
    it.each([
      ['given by the Owner', grant, 'olga'],
      ['given by an Admin', grant, 'ada'],
      ['taken away by an Admin', revoke, 'ada'],
    ])('answers 409 when %s', async (_, call, as) => {
      const target = call === grant ? memberId('pat') : memberId('olga');
      const res = await call({ as, target, role: 'owner' });
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe('CHURCH_OWNER_ROLE_FIXED');
      expect(await holdersOf('owner')).toEqual(['olga']);
      expect(await audits()).toEqual([]);
    });

    it('is refused as a role to whoever may not give Administrador', async () => {
      const res = await grant({
        as: 'wes',
        target: memberId('pat'),
        role: 'owner',
      });
      expect(res.statusCode).toBe(403);
    });
  });

  describe('a role these operations do not give', () => {
    it.each([
      ['Ministry Leader', 'ministry-leader', null],
      ['Ministry Leader of a Ministry', 'ministry-leader', 'worship'],
      ['Volunteer', 'volunteer', null],
      ['Member', 'member', null],
      ['an unknown role', 'pastor', null],
      ['Administrador with a Ministry', 'admin', 'worship'],
      ['Financeiro with a Ministry', 'finance', 'worship'],
    ])('answers 422 for %s, and writes nothing', async (_, role, ministry) => {
      const ministryId = ministry ? worshipId : null;
      for (const call of [grant, revoke]) {
        const res = await call({
          as: 'olga',
          target: memberId('ben'),
          role,
          ministryId,
        });
        expect(res.statusCode, `${call.name} ${role}`).toBe(422);
        expect(res.json().error).toBe('ACCESS_ROLE_NOT_GRANTABLE');
      }
      expect(await adminsOf(CHURCH_A)).toEqual([
        'ada admin',
        'ben admin',
        'fin finance',
        'olga owner',
      ]);
      expect(await audits()).toEqual([]);
    });
  });

  describe('somebody who may only drop their own', () => {
    it("is refused at the first 403 on somebody else's page, missing or not", async () => {
      for (const target of [
        memberId('ada'),
        'no-such-member',
        memberId('pat', CHURCH_B),
      ]) {
        for (const call of [grant, revoke]) {
          const res = await call({ as: 'fin', target, role: 'admin' });
          expect(res.statusCode, `${call.name} ${target}`).toBe(403);
          expect(res.json().error).toBe('FORBIDDEN');
        }
      }
    });
  });

  // The person detail asks the same permission whether to send Church access
  // at all: on their own page an Owner or Admin still gets it.
  it.each([
    ['the Owner', 'olga'],
    ['an Admin', 'ada'],
  ])('still shows %s their own Church access', async (_, as) => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${memberId(as)}`,
      headers: { [USER_HEADER]: as },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().churchAccess).toMatchObject({
      isSelf: true,
      canGiveRoles: true,
    });
  });

  describe('what getPerson tells each reader', () => {
    const detail = async ({ as, target }: { as: string; target: string }) => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/people/${memberId(target)}`,
        headers: { [USER_HEADER]: as },
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    };
    const accessSeen = async (call: { as: string; target: string }) => {
      const { churchAccess } = await detail(call);
      const { canGiveRoles, roles, givableRoles } = churchAccess;
      return { canGiveRoles, roles, givableRoles };
    };

    it.each([
      [
        'the Owner on a Member',
        'olga',
        'pat',
        { roles: [], givableRoles: ['admin', 'finance'] },
      ],
      [
        'the Owner on an Admin',
        'olga',
        'ada',
        {
          roles: [
            { role: 'admin', since: expect.any(String), canTakeAway: true },
          ],
          givableRoles: ['finance'],
        },
      ],
      [
        'the Owner on a Finance holder',
        'olga',
        'fin',
        {
          roles: [
            { role: 'finance', since: expect.any(String), canTakeAway: true },
          ],
          givableRoles: ['admin'],
        },
      ],
      [
        'an Admin on a Member',
        'ada',
        'pat',
        { roles: [], givableRoles: ['admin'] },
      ],
      [
        'an Admin on another Admin',
        'ada',
        'ben',
        {
          roles: [
            { role: 'admin', since: expect.any(String), canTakeAway: true },
          ],
          givableRoles: [],
        },
      ],
      [
        'an Admin on a Finance holder',
        'ada',
        'fin',
        {
          roles: [
            { role: 'finance', since: expect.any(String), canTakeAway: false },
          ],
          givableRoles: ['admin'],
        },
      ],
    ])('%s', async (_, as, target, expected) => {
      expect(await accessSeen({ as, target })).toEqual({
        canGiveRoles: true,
        ...expected,
      });
    });

    it('never finds an Owner who was also given Administrador: the database refuses the pair', async () => {
      const refused = db
        .insert(accessGrant)
        .values({ churchId: CHURCH_A, userId: 'olga', role: 'admin' });

      await expect(refused).rejects.toMatchObject({
        cause: { constraint: 'access_grant_owner_or_admin_idx' },
      });
    });

    it('fixes the Owner role of an Owner with Financeiro, and offers no Administrador', async () => {
      await db
        .insert(accessGrant)
        .values({ churchId: CHURCH_A, userId: 'olga', role: 'finance' });
      expect(await accessSeen({ as: 'olga', target: 'olga' })).toEqual({
        canGiveRoles: true,
        roles: [
          { role: 'owner', since: expect.any(String), canTakeAway: false },
          { role: 'finance', since: expect.any(String), canTakeAway: true },
        ],
        givableRoles: [],
      });
    });

    it.each([
      ['the Owner with Financeiro', 'olga', ['owner', 'finance']],
      ['an Admin with Financeiro', 'ada', ['admin', 'finance']],
    ])('names the roles held Owner first, then Administrador, then Financeiro: %s', async (_, target, inOrder) => {
      await db
        .insert(accessGrant)
        .values({ churchId: CHURCH_A, userId: target, role: 'finance' });

      const { roles } = await accessSeen({ as: 'olga', target });

      expect(roles.map(({ role }: { role: string }) => role)).toEqual(inOrder);
    });

    it('says since when each role is held, and nothing when nobody knows', async () => {
      const givenAt = new Date('2026-03-02T12:30:00.000Z');
      await db
        .insert(accessGrant)
        .values({ churchId: CHURCH_A, userId: 'ada', role: 'finance' });
      await db
        .update(accessGrant)
        .set({ createdAt: givenAt })
        .where(inArray(accessGrant.role, ['admin', 'ministry-leader']));
      await db
        .update(accessGrant)
        .set({ createdAt: null })
        .where(eq(accessGrant.role, 'finance'));

      const { roles } = await accessSeen({ as: 'olga', target: 'ada' });
      expect(roles).toEqual([
        { role: 'admin', since: givenAt.toISOString(), canTakeAway: true },
        { role: 'finance', since: null, canTakeAway: true },
      ]);

      const leaderSince = async () => {
        const { ministries } = await detail({ as: 'olga', target: 'wes' });
        return ministries.map(
          (card: { leaderSince: string | null }) => card.leaderSince,
        );
      };
      expect(await leaderSince()).toEqual([givenAt.toISOString()]);
      await db
        .update(accessGrant)
        .set({ createdAt: null })
        .where(eq(accessGrant.role, 'ministry-leader'));
      expect(await leaderSince()).toEqual([null]);
    });

    it('shows a leader on their own page only the Ministry they lead, not one they just serve in', async () => {
      const { id: kidsId } = await buildMinistry({
        db,
        churchId: CHURCH_A,
        name: 'Kids',
      });
      const [profile] = await db
        .select({ id: volunteer.id })
        .from(volunteer)
        .where(eq(volunteer.userId, 'wes'));
      await buildMinistryMembership({
        db,
        churchId: CHURCH_A,
        volunteerId: profile?.id ?? '',
        ministryId: kidsId,
        ministryAccessLevel: 'volunteer',
        status: 'active',
        roleIds: [],
      });

      // The Acesso tab has one line per Ministry of this answer.
      const own = await detail({ as: 'wes', target: 'wes' });
      expect(own.ministries).toMatchObject([
        { ministryId: worshipId, ministryAccessLevel: 'leader' },
      ]);

      const seenByOwner = await detail({ as: 'olga', target: 'wes' });
      expect(seenByOwner.ministries).toMatchObject([
        { ministryAccessLevel: 'volunteer', leaderSince: null },
        { ministryId: worshipId, leaderSince: expect.any(String) },
      ]);
    });

    it('tells a leader of their own roles on their own page only, and gives them nothing to give', async () => {
      const own = await detail({ as: 'wes', target: 'wes' });
      expect(own.churchAccess).toEqual({
        accessLevel: 'member',
        isOwner: false,
        isSelf: true,
        canGiveRoles: false,
        roles: [],
        givableRoles: [],
        ownershipTransfer: { pending: null, start: null },
      });
      // Stepping down is its own hint: nobody's level is theirs to change.
      expect(own.ministries).toMatchObject([
        { canDropLeadership: true, canChangeMinistryAccess: false },
      ]);

      const other = await detail({ as: 'wes', target: 'ben' });
      expect(other).not.toHaveProperty('churchAccess');
      expect(other.ministries).toMatchObject([
        { canDropLeadership: false, canChangeMinistryAccess: false },
      ]);
    });

    it('offers a leader their own Financeiro to drop', async () => {
      await db
        .insert(accessGrant)
        .values({ churchId: CHURCH_A, userId: 'wes', role: 'finance' });
      expect(await accessSeen({ as: 'wes', target: 'wes' })).toEqual({
        canGiveRoles: false,
        roles: [
          { role: 'finance', since: expect.any(String), canTakeAway: true },
        ],
        givableRoles: [],
      });
    });
  });
});
