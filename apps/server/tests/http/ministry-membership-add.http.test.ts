import { appConfig } from '@church/app-config';
import {
  availabilityCheck,
  churchModule,
  identityAudit,
  invitation,
  member,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  role,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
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
import { MinistryMembersController } from '@/modules/core/api/controllers/ministry-members-controller';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryMembersListManager } from '@/modules/core/application/db-ministry-members-list-manager';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { encodeMinistryPersonCursor } from '@/modules/core/domain/ministry-person-cursor';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryMembersRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-members.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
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
import { AssignControllers } from '@/tests/test-support/assign-controllers';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';
import { createChurchNotificationsSpy } from '@/tests/test-support/church-notifications-spy';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import { createSchedulingManagers } from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import {
  FOREIGN_IMAGE,
  photoKeyOf,
  photoUrlOf,
  setAccountImage,
} from '@/tests/test-support/stored-account-image';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const activeChurchResolver = { resolve: vi.fn() };

const db = schedulingTestDb;
const CHURCH_A = 'a7777777-7777-4777-8777-777777777777';
const CHURCH_B = 'a8888888-8888-4888-8888-888888888888';
const NOW = '2026-11-03T12:00:00.000Z';
const USER_HEADER = 'x-test-user';

let app: FastifyTypedInstance;
const notifications = createChurchNotificationsSpy();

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
  // Real managers, repositories, AuthorityService and PostgreSQL; only session and Active Church are seams.
  const controller = new MinistryMembersController({
    sessionGateway: testSessionGateway(),
    ministryMembersListManager: new DbMinistryMembersListManager({
      objectStorage: new InMemoryObjectStorage(),
      ministryMembersRepository: new DrizzleMinistryMembersRepository({ db }),
      config: appConfig,
    }),
    ministryMembershipManager: new DbMinistryMembershipManager({
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      authorityManager,
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      membershipRepository: new DrizzleMinistryMembershipRepository({ db }),
      roleRepository: new DrizzleRoleRepository({ db }),
      membershipChanges: buildDrizzleMembershipChanges({ db, notifications }),
      notifications,
      undoWindows: new UndoWindows({
        outboxRepository: new DrizzleOutboxRepository({ db }),
        config: appConfig,
      }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    }),
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: appConfig,
  });
  const scheduling = createSchedulingManagers();
  // The leader's Ask, answers and Publish, behind stubbed area gates: their authority is not under test.
  const stubbedGate = {
    decideMinistryPermission: async () => ({ allowed: true }),
    decidePermissionAnywhere: async () => ({ allowed: true }),
    decideParticipationPermission: async () => ({ allowed: true }),
    decideShiftPermission: async () => ({ allowed: true }),
  } as never;
  const assign = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...scheduling.participationModules,
    assignmentManager: scheduling.assignmentManager,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: stubbedGate,
    schedulingAuthority: stubbedGate,
    config: appConfig,
  });
  const prepare = new PrepareControllers({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    ...scheduling.participationModules,
    availabilityCheckManager: new DbAvailabilityCheckManager({
      participationRepository: new DrizzleMinistryParticipationRepository({
        db,
      }),
      availabilityCheckRepository: new DrizzleAvailabilityCheckRepository({
        db,
      }),
      cycleRepository: new DrizzleCycleRepository({ db }),
      ministryRepository,
      churchRepository: new DrizzleChurchRepository({ db }),
      availabilityOpener: buildDrizzleAvailabilityOpener({ db }),
      notifications,
      unitOfWork: new DrizzleUnitOfWork({ db }),
      config: appConfig,
    }),
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: stubbedGate,
    schedulingAuthority: stubbedGate,
  });
  await app.register(
    async (instance) => {
      for (const routes of [controller, assign, prepare]) {
        instance.register(routes.registerRoutes.bind(routes), {
          prefix: routes.prefix,
        });
      }
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

afterEach(() => {
  resetClock();
});

const memberId = (key: string, church = CHURCH_A) =>
  `m-${key}-${church.slice(0, 2)}`;

interface PersonInput {
  key: string;
  name?: string;
  church?: string;
  access?: 'admin' | 'member';
}

async function person({
  key,
  name = key,
  church = CHURCH_A,
  access = 'member',
}: PersonInput) {
  await buildUser({
    db,
    id: key,
    name,
    email: `${key}@add.test`,
  }).catch(() => undefined);
  await buildChurchMembership({
    db,
    id: memberId(key, church),
    churchId: church,
    userId: key,
    accessLevel: access,
  });
}

interface ServesInput {
  key: string;
  ministryId: string;
  level: 'leader' | 'volunteer';
  roleIds?: string[];
  church?: string;
  ended?: boolean;
}

const volunteers = new Map<string, string>();
const memberships = new Map<string, string>();

async function serves({
  key,
  ministryId,
  level,
  roleIds = [],
  church = CHURCH_A,
  ended,
}: ServesInput) {
  let volunteerId = volunteers.get(`${key}:${church}`);
  if (!volunteerId) {
    volunteerId = (await buildVolunteer({ db, churchId: church, userId: key }))
      .id;
    volunteers.set(`${key}:${church}`, volunteerId);
  }
  const membership = await buildMinistryMembership({
    db,
    churchId: church,
    volunteerId,
    ministryId,
    ministryAccessLevel: level,
    status: ended ? 'inactive' : 'active',
    leftAt: ended
      ? parseInstant({ value: '2026-02-01T00:00:00.000Z' })
      : undefined,
    roleIds,
  });
  memberships.set(`${key}:${ministryId}`, membership.id);
  return membership.id;
}

interface Fixture {
  worship: string;
  kids: string;
  archived: string;
  foreign: string;
  vocals: string;
  guitar: string;
  /** Archived. */
  keys: string;
  teacher: string;
}

let f: Fixture;

beforeEach(async () => {
  vi.resetAllMocks();
  volunteers.clear();
  memberships.clear();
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
  activeChurchResolver.resolve.mockImplementation(
    async ({ userId }: { userId: string }) => {
      const volunteerId = volunteers.get(`${userId}:${CHURCH_A}`) ?? null;
      return {
        status: 'resolved',
        churchId: CHURCH_A,
        volunteerId,
        autoSelected: false,
      };
    },
  );
  await resetSchedulingPhase3Db();
  await buildChurch({
    db,
    id: CHURCH_A,
    name: 'A',
    slug: 'add-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'Igreja B',
    slug: 'add-b',
    timezone: 'UTC',
  });
  const worship = (
    await buildMinistry({ db, churchId: CHURCH_A, name: 'Worship' })
  ).id;
  const kids = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Kids' }))
    .id;
  const archived = (
    await buildMinistry({ db, churchId: CHURCH_A, name: 'Old' })
  ).id;
  const foreign = (
    await buildMinistry({ db, churchId: CHURCH_B, name: 'B Band' })
  ).id;
  const roleOf = async (ministryId: string, name: string) =>
    (await buildRole({ db, churchId: CHURCH_A, ministryId, name })).id;
  f = {
    worship,
    kids,
    archived,
    foreign,
    vocals: await roleOf(worship, 'Vocals'),
    guitar: await roleOf(worship, 'Guitar'),
    keys: await roleOf(worship, 'Keys'),
    teacher: await roleOf(kids, 'Teacher'),
  };
  await db
    .update(role)
    .set({ archivedAt: new Date('2026-03-01T00:00:00.000Z') })
    .where(eq(role.id, f.keys));
  await db
    .update(ministry)
    .set({ deletedAt: new Date('2026-03-01T00:00:00.000Z') })
    .where(eq(ministry.id, f.archived));

  await person({ key: 'ada', name: 'Ada Admin', access: 'admin' });
  await person({ key: 'lea', name: 'Lea Leader' });
  await serves({ key: 'lea', ministryId: f.worship, level: 'leader' });
  await person({ key: 'kim', name: 'Kim Kids' });
  await serves({ key: 'kim', ministryId: f.kids, level: 'leader' });
  await person({ key: 'val', name: 'Val Volunteer' });
  await serves({
    key: 'val',
    ministryId: f.worship,
    level: 'volunteer',
    roleIds: [f.vocals],
  });
  // Serves in Kids only: has a Volunteer profile here, not in Worship.
  await person({ key: 'sid', name: 'Sid Kids' });
  await serves({
    key: 'sid',
    ministryId: f.kids,
    level: 'volunteer',
    roleIds: [f.teacher],
  });
  await person({ key: 'pat', name: 'Pat Plain' });
  await person({ key: 'eve', name: 'Eve Ended' });
  await serves({
    key: 'eve',
    ministryId: f.worship,
    level: 'volunteer',
    roleIds: [f.guitar],
    ended: true,
  });
  // A member here whose active Volunteer profile is in Church B.
  await person({ key: 'bo', name: 'Bo Both' });
  await person({ key: 'bo', church: CHURCH_B });
  await serves({
    key: 'bo',
    ministryId: f.foreign,
    level: 'volunteer',
    church: CHURCH_B,
  });
  // Only in Church B.
  await person({ key: 'out', name: 'Otto Outside', church: CHURCH_B });
  // Only a pending Church Invitation to A.
  await buildUser({
    db,
    id: 'inv',
    name: 'Ina Invited',
    email: 'inv@add.test',
  });
  await db.insert(invitation).values({
    id: 'inv-a',
    organizationId: CHURCH_A,
    email: 'inv@add.test',
    betterAuthRole: 'member',
    status: 'pending',
    expiresAt: new Date('2026-12-31T00:00:00.000Z'),
    inviterId: 'ada',
  });
});

interface AddInput {
  as: string;
  member: string;
  ministryId?: string;
  level?: 'leader' | 'volunteer';
  roleIds?: string[];
}

const add = ({
  as,
  member,
  ministryId = f.worship,
  level = 'volunteer',
  roleIds = [],
}: AddInput) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/members`,
    headers: { [USER_HEADER]: as },
    payload: {
      memberId: memberId(member),
      ministryAccessLevel: level,
      roleIds,
    },
  });

const activeMemberships = async (userId: string, ministryId: string) =>
  db
    .select({
      id: ministryMembership.id,
      status: ministryMembership.status,
      level: storedMinistryLevel,
    })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(
      and(
        eq(volunteer.userId, userId),
        eq(ministryMembership.ministryId, ministryId),
      ),
    );

const heldRoles = async (membershipId: string) =>
  (
    await db
      .select({ roleId: ministryMembershipRole.roleId })
      .from(ministryMembershipRole)
      .where(eq(ministryMembershipRole.ministryMembershipId, membershipId))
  )
    .map(({ roleId }) => roleId)
    .sort();

const profiles = (userId: string) =>
  db
    .select({ id: volunteer.id, churchId: volunteer.churchId })
    .from(volunteer)
    .where(eq(volunteer.userId, userId));

const audits = () => db.select().from(identityAudit);

describe('POST /ministries/:ministryId/members', () => {
  it('lets a ChurchAdmin add a Church Member at volunteer level, creating their Volunteer profile', async () => {
    const res = await add({
      as: 'ada',
      member: 'pat',
      roleIds: [f.vocals, f.guitar],
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    const [created] = await activeMemberships('pat', f.worship);
    expect(body).toEqual({
      membershipId: created?.id,
      memberId: memberId('pat'),
      ministry: { id: f.worship, name: 'Worship' },
      ministryAccessLevel: 'volunteer',
      roles: [
        { id: f.guitar, name: 'Guitar', archived: false },
        { id: f.vocals, name: 'Vocals', archived: false },
      ],
      notificationPending: true,
      undoWindow: {
        undoKey: expect.any(String),
        endsAt: '2026-11-03T12:00:10.000Z',
      },
    });
    expect(created).toMatchObject({ status: 'active', level: 'volunteer' });
    expect(await heldRoles(body.membershipId)).toEqual(
      [f.vocals, f.guitar].sort(),
    );
    expect(await profiles('pat')).toEqual([
      { id: expect.any(String), churchId: CHURCH_A },
    ]);
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'pat',
      action: 'ministry_membership_added',
      timestamp: new Date(NOW),
      details: {
        churchMembershipId: memberId('pat'),
        ministryMembershipId: body.membershipId,
        ministryId: f.worship,
        accessLevel: 'volunteer',
        roleIds: [f.vocals, f.guitar].sort(),
        createdVolunteerProfile: true,
      },
    });
  });

  it('lets a ChurchAdmin add themselves as Ministry leader with no Role', async () => {
    const res = await add({ as: 'ada', member: 'ada', level: 'leader' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      memberId: memberId('ada'),
      ministryAccessLevel: 'leader',
      roles: [],
      notificationPending: false,
      undoWindow: {
        undoKey: expect.any(String),
        endsAt: '2026-11-03T12:00:10.000Z',
      },
    });
    expect(await activeMemberships('ada', f.worship)).toEqual([
      { id: res.json().membershipId, status: 'active', level: 'leader' },
    ]);
  });

  it('lets an Admin who is not the Owner add themselves as Ministry leader', async () => {
    // Ada, the Church's first admin, is its Owner.
    await person({ key: 'adm', name: 'Adm Admin', access: 'admin' });

    const res = await add({ as: 'adm', member: 'adm', level: 'leader' });

    expect(res.statusCode).toBe(201);
    expect(await activeMemberships('adm', f.worship)).toEqual([
      { id: res.json().membershipId, status: 'active', level: 'leader' },
    ]);
  });

  // Every Member may drop their own role; that never lets them give one.
  it('refuses a Member or a Ministry leader adding themselves as leader', async () => {
    // Kim leads Kids, so Worship is hidden from them, as before.
    for (const [as, status] of [
      ['pat', 403],
      ['kim', 404],
    ] as const) {
      const res = await add({ as, member: as, level: 'leader' });
      expect(res.statusCode, as).toBe(status);
      expect(await activeMemberships(as, f.worship)).toEqual([]);
    }
  });

  it('reuses an existing Volunteer profile in this Church', async () => {
    const res = await add({
      as: 'ada',
      member: 'sid',
      level: 'leader',
      roleIds: [f.vocals],
    });

    expect(res.statusCode).toBe(201);
    expect(await profiles('sid')).toEqual([
      { id: volunteers.get(`sid:${CHURCH_A}`), churchId: CHURCH_A },
    ]);
    const [row] = await audits();
    expect(row?.details).toMatchObject({ createdVolunteerProfile: false });
  });

  it('lets a Ministry leader add a Church Member to their own Ministry at volunteer level', async () => {
    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ ministryAccessLevel: 'volunteer' });
  });

  it('refuses a Ministry leader adding at leader level with 403 and another Ministry with 404', async () => {
    const asLeader = await add({ as: 'lea', member: 'pat', level: 'leader' });
    expect(asLeader.statusCode).toBe(403);

    const elsewhere = await add({
      as: 'lea',
      member: 'pat',
      ministryId: f.kids,
      roleIds: [f.teacher],
    });
    expect(elsewhere.statusCode).toBe(404);

    expect(await activeMemberships('pat', f.worship)).toEqual([]);
    expect(await activeMemberships('pat', f.kids)).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('refuses a caller who manages no Ministry with 403', async () => {
    const res = await add({ as: 'pat', member: 'pat', roleIds: [f.vocals] });
    expect(res.statusCode).toBe(403);
  });

  it('answers 404 for an unknown Church Member, one of another Church, and an archived, unknown or foreign Ministry', async () => {
    const unknown = await app.inject({
      method: 'POST',
      url: `/api/v1/ministries/${f.worship}/members`,
      headers: { [USER_HEADER]: 'ada' },
      payload: {
        memberId: 'm-nobody',
        ministryAccessLevel: 'leader',
        roleIds: [],
      },
    });
    expect(unknown.statusCode).toBe(404);
    const outsider = await app.inject({
      method: 'POST',
      url: `/api/v1/ministries/${f.worship}/members`,
      headers: { [USER_HEADER]: 'ada' },
      payload: {
        memberId: memberId('out', CHURCH_B),
        ministryAccessLevel: 'leader',
        roleIds: [],
      },
    });
    expect(outsider.statusCode).toBe(404);
    for (const ministryId of [
      f.archived,
      f.foreign,
      'f0000000-0000-4000-8000-000000000000',
    ]) {
      const res = await add({
        as: 'ada',
        member: 'pat',
        ministryId,
        level: 'leader',
      });
      expect(res.statusCode).toBe(404);
    }
    expect(await profiles('pat')).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('refuses volunteer level with no Role with 422', async () => {
    const res = await add({ as: 'ada', member: 'pat', roleIds: [] });

    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe('VALIDATION_ERROR');
    expect(await profiles('pat')).toEqual([]);
  });

  it('refuses an archived Role and a Role of another Ministry', async () => {
    for (const roleIds of [[f.vocals, f.keys], [f.teacher]]) {
      const res = await add({ as: 'ada', member: 'pat', roleIds });
      expect(res.statusCode).toBe(422);
      expect(res.json().error).toBe('INVALID_MINISTRY_ROLE');
    }
    expect(await profiles('pat')).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('refuses someone already an active member with 409', async () => {
    const res = await add({ as: 'ada', member: 'val', roleIds: [f.guitar] });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('ALREADY_MINISTRY_MEMBER');
    expect(await heldRoles(memberships.get(`val:${f.worship}`) ?? '')).toEqual([
      f.vocals,
    ]);
  });

  it('refuses someone who volunteers in another Church with 409, never naming it', async () => {
    const res = await add({ as: 'ada', member: 'bo', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body.error).toBe('VOLUNTEERS_IN_ANOTHER_CHURCH');
    expect(JSON.stringify(body)).not.toContain(CHURCH_B);
    expect(JSON.stringify(body)).not.toContain('Igreja B');
    expect(await profiles('bo')).toHaveLength(1);
  });

  it('adds back someone whose membership ended as a fresh membership, keeping the ended one', async () => {
    const ended = memberships.get(`eve:${f.worship}`);

    const res = await add({ as: 'ada', member: 'eve', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(201);
    const fresh = res.json().membershipId;
    expect(fresh).not.toBe(ended);
    const rows = await activeMemberships('eve', f.worship);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: ended, status: 'inactive', level: 'volunteer' },
        { id: fresh, status: 'active', level: 'volunteer' },
      ]),
    );
    expect(await heldRoles(ended ?? '')).toEqual([f.guitar]);
    expect(await heldRoles(fresh)).toEqual([f.vocals]);
    expect(await profiles('eve')).toHaveLength(1);
  });

  it('turns two concurrent adds of the same person into one membership and one conflict', async () => {
    const holder = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await holder.connect();
    let results: Awaited<ReturnType<typeof add>>[];
    try {
      await holder.query('BEGIN');
      await holder.query(
        `SELECT id FROM church WHERE id = '${CHURCH_A}' FOR NO KEY UPDATE`,
      );
      const first = add({ as: 'ada', member: 'pat', roleIds: [f.vocals] });
      await waitForLockWaiters({ holder, count: 1 });
      const second = add({ as: 'lea', member: 'pat', roleIds: [f.guitar] });
      await waitForLockWaiters({ holder, count: 2 });
      await holder.query('COMMIT');
      results = await Promise.all([first, second]);
    } finally {
      await holder.end();
    }

    expect(results.map((r) => r.statusCode)).toEqual([201, 409]);
    expect(results[1]?.json().error).toBe('ALREADY_MINISTRY_MEMBER');
    expect(await activeMemberships('pat', f.worship)).toHaveLength(1);
    expect(await profiles('pat')).toHaveLength(1);
    expect(await audits()).toHaveLength(1);
  });

  it('tells the person added by someone else, with identifiers only', async () => {
    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(201);
    expect(notifications.enqueue).toHaveBeenCalledTimes(1);
    expect(notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'ministry_added',
        to: [{ userId: 'pat', churchId: CHURCH_A }],
        data: {
          membershipId: res.json().membershipId,
          ministryId: f.worship,
          actorId: 'lea',
        },
      }),
    );
    // Held for the shared undo window the add answers (Desfazer, #1443).
    expect(notifications.enqueue.mock.calls[0]?.[0]).toHaveProperty('hold', {
      undoKey: res.json().undoWindow.undoKey,
      endsAt: parseInstant({ value: res.json().undoWindow.endsAt }),
    });
  });

  it('tells no one about a self-add', async () => {
    const res = await add({ as: 'ada', member: 'ada', level: 'leader' });

    expect(res.statusCode).toBe(201);
    expect(res.json().notificationPending).toBe(false);
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });

  it('tells no one when the add is refused', async () => {
    await add({ as: 'ada', member: 'val', roleIds: [f.guitar] });
    await add({ as: 'lea', member: 'pat', level: 'leader' });
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });
});

describe('POST /ministries/:ministryId/members while a Schedule asks for availability', () => {
  interface AnswersRow {
    volunteerId: string;
    state: string;
    unavailableShiftCount: number;
    shiftCount: number;
  }

  interface ScheduleInput {
    /** Asked by lea once built; otherwise left preparing. */
    asked?: boolean;
  }

  /** A Worship Schedule in March: Manhã needs Vocals, Noite needs Guitar. */
  async function schedule({ asked = true }: ScheduleInput = {}) {
    const at = (value: string) => parseInstant({ value });
    const cycle = await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Março',
      startDate: '2027-03-01' as never,
      endDate: '2027-03-28' as never,
      state: 'open',
    });
    const event = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycle.id,
      title: 'Culto Março',
      start: at('2027-03-07T09:00:00.000Z'),
      end: at('2027-03-07T21:00:00.000Z'),
      status: 'scheduled',
    });
    const block = await buildEventTimeBlock({
      db,
      churchId: CHURCH_A,
      eventId: event.id,
      start: at('2027-03-07T09:00:00.000Z'),
      end: at('2027-03-07T21:00:00.000Z'),
    });
    const participation = await buildMinistryParticipation({
      db,
      churchId: CHURCH_A,
      ministryId: f.worship,
      eventId: event.id,
      state: 'preparing',
      eventTimeBlockIds: [block.id],
    });
    const sector = await buildSector({
      db,
      churchId: CHURCH_A,
      ministryId: f.worship,
      name: 'Stage Março',
    });
    const shiftNeeding = async (roleId: string, start: string, end: string) => {
      const shift = await buildShift({
        db,
        churchId: CHURCH_A,
        participationId: participation.id,
        eventTimeBlockId: block.id,
        start: at(start),
        end: at(end),
      });
      const requirement = await buildShiftRequirement({
        db,
        churchId: CHURCH_A,
        participationId: participation.id,
        shiftId: shift.id,
        roleId,
        sectorId: sector.id,
        peopleNeeded: 1,
      });
      return { ...shift, requirementId: requirement.id };
    };
    const manha = await shiftNeeding(
      f.vocals,
      '2027-03-07T09:00:00.000Z',
      '2027-03-07T11:00:00.000Z',
    );
    const noite = await shiftNeeding(
      f.guitar,
      '2027-03-07T19:00:00.000Z',
      '2027-03-07T21:00:00.000Z',
    );
    if (asked) expect((await ask(cycle)).statusCode).toBe(200);
    notifications.enqueue.mockClear();
    return { cycle, participation, manha, noite };
  }

  const ask = (cycle: { id: string }) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/prepare/cycles/${cycle.id}/ask-availability`,
      headers: { [USER_HEADER]: 'lea' },
      payload: { ministryId: f.worship },
    });

  async function answers(cycle: { id: string }) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/prepare/cycles/${cycle.id}/availability-status?ministryId=${f.worship}`,
      headers: { [USER_HEADER]: 'lea' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { asked: number; statuses: AnswersRow[] };
    const rowOf = async (key: string) => {
      const [profile] = await profiles(key);
      return body.statuses.find((row) => row.volunteerId === profile?.id);
    };
    return { ...body, rowOf };
  }

  const checksOf = (membershipId: string) =>
    db
      .select({
        id: availabilityCheck.id,
        cycleId: availabilityCheck.cycleId,
        state: availabilityCheck.state,
        confirmedAt: availabilityCheck.confirmedAt,
        withdrawnAt: availabilityCheck.withdrawnAt,
      })
      .from(availabilityCheck)
      .where(eq(availabilityCheck.ministryMembershipId, membershipId));

  const enqueuedKinds = () =>
    notifications.enqueue.mock.calls.map(([call]) => call.kind);

  it('opens the check at once, pending in the leader’s answers, with no availability_opened', async () => {
    const { cycle } = await schedule();
    expect((await answers(cycle)).asked).toBe(1);

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(201);
    expect(await checksOf(res.json().membershipId)).toMatchObject([
      { cycleId: cycle.id, state: 'pending', withdrawnAt: null },
    ]);
    const after = await answers(cycle);
    expect(after.asked).toBe(2);
    expect(await after.rowOf('pat')).toMatchObject({
      state: 'pending',
      unavailableShiftCount: 0,
      shiftCount: 1,
    });
    expect(enqueuedKinds()).toEqual(['ministry_added']);
  });

  /** The one `ministry_added` enqueued, its data as stored. */
  const addedData = () =>
    notifications.enqueue.mock.calls.find(
      ([call]) => call.kind === 'ministry_added',
    )?.[0].data;

  /** A Worship Schedule of its own Cycle, published, with no Shift. */
  async function publishedSchedule(name: string, from: string, to: string) {
    const cycle = await buildCycle({
      db,
      churchId: CHURCH_A,
      name,
      startDate: from as never,
      endDate: to as never,
      state: 'open',
    });
    const event = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: cycle.id,
      title: `Culto ${name}`,
      start: parseInstant({ value: `${from}T09:00:00.000Z` }),
      end: parseInstant({ value: `${from}T11:00:00.000Z` }),
      status: 'scheduled',
    });
    const block = await buildEventTimeBlock({
      db,
      churchId: CHURCH_A,
      eventId: event.id,
      start: parseInstant({ value: `${from}T09:00:00.000Z` }),
      end: parseInstant({ value: `${from}T11:00:00.000Z` }),
    });
    await buildMinistryParticipation({
      db,
      churchId: CHURCH_A,
      ministryId: f.worship,
      eventId: event.id,
      state: 'published',
      eventTimeBlockIds: [block.id],
    });
    return cycle;
  }

  it('names the check the add opened in the added Notification', async () => {
    const { cycle } = await schedule();

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    const [check] = await checksOf(res.json().membershipId);
    expect(addedData()).toEqual({
      membershipId: res.json().membershipId,
      ministryId: f.worship,
      actorId: 'lea',
      openChecks: [
        { cycleId: cycle.id, cycleName: 'Março', checkId: check?.id },
      ],
    });
  });

  it('names a published Schedule of a Cycle not ended, and none of an ended one', async () => {
    const { cycle, participation } = await schedule();
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, participation.id));
    await publishedSchedule('Outubro', '2026-10-01', '2026-10-25');

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(addedData()).toEqual({
      membershipId: res.json().membershipId,
      ministryId: f.worship,
      actorId: 'lea',
      publishedSchedules: [{ cycleId: cycle.id, cycleName: 'Março' }],
    });
  });

  it('names both an open check and a published Schedule, earliest Cycle first', async () => {
    const { cycle: march } = await schedule();
    const november = await publishedSchedule(
      'Novembro',
      '2026-11-01',
      '2026-11-29',
    );

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    const [check] = await checksOf(res.json().membershipId);
    expect(addedData()).toEqual({
      membershipId: res.json().membershipId,
      ministryId: f.worship,
      actorId: 'lea',
      openChecks: [
        { cycleId: march.id, cycleName: 'Março', checkId: check?.id },
      ],
      publishedSchedules: [{ cycleId: november.id, cycleName: 'Novembro' }],
    });
  });

  it('under the Lock opens the check but asks for no answer: only the published Schedule is named (spec #1552)', async () => {
    const { cycle: march } = await schedule();
    const november = await publishedSchedule(
      'Novembro',
      '2026-11-01',
      '2026-11-29',
    );
    // Locked as the job applies a Lock: on, read-only since now.
    await db
      .update(churchModule)
      .set({ lockedSince: new Date() })
      .where(
        and(
          eq(churchModule.churchId, CHURCH_A),
          eq(churchModule.module, 'scheduling'),
        ),
      );

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(res.statusCode).toBe(201);
    expect(await checksOf(res.json().membershipId)).toMatchObject([
      { cycleId: march.id, state: 'pending', withdrawnAt: null },
    ]);
    expect(addedData()).toEqual({
      membershipId: res.json().membershipId,
      ministryId: f.worship,
      actorId: 'lea',
      publishedSchedules: [{ cycleId: november.id, cycleName: 'Novembro' }],
    });
  });

  it('names every published Schedule earliest Cycle first, and none still partly assigning', async () => {
    const may = await publishedSchedule('Maio', '2027-05-01', '2027-05-30');
    const april = await publishedSchedule('Abril', '2027-04-01', '2027-04-25');
    const june = await publishedSchedule('Junho', '2027-06-01', '2027-06-27');
    const lateEvent = await buildEvent({
      db,
      churchId: CHURCH_A,
      cycleId: june.id,
      title: 'Culto Junho 2',
      start: parseInstant({ value: '2027-06-13T09:00:00.000Z' }),
      end: parseInstant({ value: '2027-06-13T11:00:00.000Z' }),
      status: 'scheduled',
    });
    const lateBlock = await buildEventTimeBlock({
      db,
      churchId: CHURCH_A,
      eventId: lateEvent.id,
      start: parseInstant({ value: '2027-06-13T09:00:00.000Z' }),
      end: parseInstant({ value: '2027-06-13T11:00:00.000Z' }),
    });
    await buildMinistryParticipation({
      db,
      churchId: CHURCH_A,
      ministryId: f.worship,
      eventId: lateEvent.id,
      state: 'assigning',
      eventTimeBlockIds: [lateBlock.id],
    });

    const res = await add({ as: 'lea', member: 'pat', roleIds: [f.vocals] });

    expect(addedData()).toEqual({
      membershipId: res.json().membershipId,
      ministryId: f.worship,
      actorId: 'lea',
      publishedSchedules: [
        { cycleId: april.id, cycleName: 'Abril' },
        { cycleId: may.id, cycleName: 'Maio' },
      ],
    });
  });

  it('opens the check of a ChurchAdmin who adds themselves, telling no one', async () => {
    const { cycle } = await schedule();

    const res = await add({
      as: 'ada',
      member: 'ada',
      level: 'leader',
      roleIds: [f.guitar],
    });

    expect(res.statusCode).toBe(201);
    expect(await checksOf(res.json().membershipId)).toMatchObject([
      { cycleId: cycle.id, state: 'pending', withdrawnAt: null },
    ]);
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });

  it('opens nothing for an add without a needed Role, nor for an add after publishing', async () => {
    const { cycle, participation } = await schedule();

    const noRole = await add({ as: 'ada', member: 'pat', level: 'leader' });
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, participation.id));
    const published = await add({
      as: 'ada',
      member: 'sid',
      roleIds: [f.vocals],
    });

    expect([noRole.statusCode, published.statusCode]).toEqual([201, 201]);
    expect(await checksOf(noRole.json().membershipId)).toEqual([]);
    expect(await checksOf(published.json().membershipId)).toEqual([]);
    expect((await answers(cycle)).asked).toBe(1);
    expect(enqueuedKinds()).toEqual(['ministry_added', 'ministry_added']);
  });

  it('reopens the earlier check of someone added back in the same ask on the new membership, pending with their answers', async () => {
    const { cycle, noite } = await schedule();
    const ended = memberships.get(`eve:${f.worship}`) ?? '';
    // eve answered, confirmed and then left during this ask.
    const earlier = await buildAvailabilityCheck({
      db,
      churchId: CHURCH_A,
      cycleId: cycle.id,
      ministryMembershipId: ended,
      state: 'confirmed',
      withdrawnAt: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
    });
    await db
      .update(availabilityCheck)
      .set({ confirmedAt: new Date('2026-11-02T09:00:00.000Z') })
      .where(eq(availabilityCheck.id, earlier.id));
    await buildUnavailableShift({
      db,
      churchId: CHURCH_A,
      availabilityCheckId: earlier.id,
      shiftId: noite.id,
    });

    const res = await add({ as: 'lea', member: 'eve', roleIds: [f.guitar] });

    expect(res.statusCode).toBe(201);
    const fresh = res.json().membershipId;
    expect(await checksOf(fresh)).toEqual([
      {
        id: earlier.id,
        cycleId: cycle.id,
        state: 'pending',
        confirmedAt: null,
        withdrawnAt: null,
      },
    ]);
    expect(await checksOf(ended)).toEqual([]);
    const after = await answers(cycle);
    expect(after.asked).toBe(2);
    expect(await after.rowOf('eve')).toMatchObject({
      state: 'pending',
      unavailableShiftCount: 1,
      shiftCount: 1,
    });
    expect(enqueuedKinds()).toEqual(['ministry_added']);
    expect(addedData()).toMatchObject({
      openChecks: [
        { cycleId: cycle.id, cycleName: 'Março', checkId: earlier.id },
      ],
    });
  });

  describe('when a Publish or an Ask overlaps', () => {
    const lockSchedule = (participationId: string) =>
      `SELECT id FROM ministry_participation WHERE id = '${participationId}' FOR NO KEY UPDATE`;
    // sid already has a Volunteer profile, which the add locks.
    const addSid = () => add({ as: 'lea', member: 'sid', roleIds: [f.vocals] });
    const sidWorship = async () =>
      (await activeMemberships('sid', f.worship))[0]?.id ?? '';
    /** val serves Manhã, so the Schedule has an Assignment to publish. */
    async function publishable() {
      const asked = await schedule();
      const [valProfile] = await profiles('val');
      await buildAssignment({
        db,
        churchId: CHURCH_A,
        participationId: asked.participation.id,
        shiftId: asked.manha.id,
        volunteerId: valProfile?.id ?? '',
        roleId: f.vocals,
        shiftRequirementId: asked.manha.requirementId,
        status: 'draft',
      });
      return asked;
    }
    const publish = (cycle: { id: string }) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/assign/cycles/${cycle.id}/publish?ministryId=${f.worship}`,
        headers: { [USER_HEADER]: 'lea' },
        payload: { confirmBelowFull: true },
      });
    type Reply = Awaited<ReturnType<typeof add>>;

    it('opens no check for an add that waited behind a Publish', async () => {
      const { cycle, participation } = await publishable();

      const [published, added] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [() => publish(cycle), addSid],
      })) as Reply[];

      expect([published?.statusCode, added?.statusCode]).toEqual([200, 201]);
      expect(await checksOf(await sidWorship())).toEqual([]);
    });

    it('keeps the check of an add that committed before a Publish', async () => {
      const { cycle, participation } = await publishable();

      const [added, published] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [addSid, () => publish(cycle)],
      })) as Reply[];

      expect([added?.statusCode, published?.statusCode]).toEqual([201, 200]);
      expect(await checksOf(await sidWorship())).toMatchObject([
        { cycleId: cycle.id, state: 'pending', withdrawnAt: null },
      ]);
    });

    for (const first of ['ask', 'add'] as const) {
      it(`finishes an add and an Ask without deadlock when the ${first} goes first, leaving one open check`, async () => {
        const { cycle, participation } = await schedule({ asked: false });
        const askNow = () => ask(cycle);

        const replies = (await holding({
          lock: lockSchedule(participation.id),
          steps: first === 'ask' ? [askNow, addSid] : [addSid, askNow],
        })) as Reply[];

        expect(replies.map((reply) => reply.statusCode).sort()).toEqual([
          200, 201,
        ]);
        expect(await checksOf(await sidWorship())).toMatchObject([
          { cycleId: cycle.id, state: 'pending', withdrawnAt: null },
        ]);
      });
    }
  });
});

interface HolderInput {
  /** Run while the holder keeps its lock; each started request must reach a lock before the next. */
  steps: (() => Promise<unknown>)[];
  lock: string;
}

/**
 * Holds a row lock from outside the app and starts each step only after
 * the previous one waits on a lock, so the queue order is the step order.
 */
async function holding({ steps, lock }: HolderInput) {
  const holder = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await holder.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(lock);
    const pending: Promise<unknown>[] = [];
    for (const step of steps) {
      pending.push(step());
      await waitForLockWaiters({ holder, count: pending.length });
    }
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

async function waitForLockWaiters({ holder, count }: WaitForLockWaitersInput) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    await holder.query('SELECT pg_stat_clear_snapshot()');
    const { rows } = await holder.query(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0].waiting >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`fewer than ${count} requests reached a lock`);
}

interface CandidateRow {
  id: string;
  name: string;
  email: string;
  isSelf: boolean;
  volunteersInAnotherChurch: boolean;
  photoUrl: string | null;
}

interface CandidatesInput {
  as?: string;
  ministryId?: string;
  query?: string;
}

async function candidates({
  as = 'ada',
  ministryId = f.worship,
  query = '',
}: CandidatesInput = {}) {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/members/candidates${query}`,
    headers: { [USER_HEADER]: as },
  });
  const body = res.json();
  return { res, body, items: (body.items ?? []) as CandidateRow[] };
}

describe('GET /ministries/:ministryId/members/candidates', () => {
  it('lists the Church Members not in the Ministry, by name then id, without invitation-only people', async () => {
    const { res, body } = await candidates();

    expect(res.statusCode).toBe(200);
    expect(body).toEqual({
      hasCandidates: true,
      items: [
        {
          id: memberId('ada'),
          name: 'Ada Admin',
          email: 'ada@add.test',
          isSelf: true,
          volunteersInAnotherChurch: false,
          photoUrl: null,
        },
        {
          id: memberId('bo'),
          name: 'Bo Both',
          email: 'bo@add.test',
          isSelf: false,
          volunteersInAnotherChurch: true,
          photoUrl: null,
        },
        {
          id: memberId('eve'),
          name: 'Eve Ended',
          email: 'eve@add.test',
          isSelf: false,
          volunteersInAnotherChurch: false,
          photoUrl: null,
        },
        {
          id: memberId('kim'),
          name: 'Kim Kids',
          email: 'kim@add.test',
          isSelf: false,
          volunteersInAnotherChurch: false,
          photoUrl: null,
        },
        {
          id: memberId('pat'),
          name: 'Pat Plain',
          email: 'pat@add.test',
          isSelf: false,
          volunteersInAnotherChurch: false,
          photoUrl: null,
        },
        {
          id: memberId('sid'),
          name: 'Sid Kids',
          email: 'sid@add.test',
          isSelf: false,
          volunteersInAnotherChurch: false,
          photoUrl: null,
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain(CHURCH_B);
  });

  it('gives each candidate their photo, and nothing for a value that is not one', async () => {
    await setAccountImage({ userId: 'pat', image: photoKeyOf('pat') });
    await setAccountImage({ userId: 'sid', image: FOREIGN_IMAGE });
    // Somebody else's photo key is as foreign as an outside address.
    await setAccountImage({ userId: 'eve', image: photoKeyOf('pat') });

    const { res, items } = await candidates();

    const photos = Object.fromEntries(
      items.map(({ name, photoUrl }) => [name, photoUrl]),
    );
    expect(photos).toMatchObject({
      'Pat Plain': photoUrlOf('pat'),
      'Sid Kids': null,
      'Eve Ended': null,
      'Kim Kids': null,
    });
    expect(res.body).not.toContain(FOREIGN_IMAGE);
  });

  it("lets the Ministry's leader read every Church Member not in it, and refuses other callers", async () => {
    const own = await candidates({ as: 'lea' });
    expect(own.res.statusCode).toBe(200);
    expect(own.items.map((i) => i.id)).toContain(memberId('kim'));

    expect((await candidates({ as: 'kim' })).res.statusCode).toBe(404);
    expect((await candidates({ as: 'pat' })).res.statusCode).toBe(403);
    for (const ministryId of [f.archived, f.foreign]) {
      expect((await candidates({ ministryId })).res.statusCode).toBe(404);
    }
  });

  it('searches name and email, and says the Ministry still has candidates when nothing matches', async () => {
    const byName = await candidates({ query: '?search=%20kids%20' });
    expect(byName.items.map((i) => i.id)).toEqual([
      memberId('kim'),
      memberId('sid'),
    ]);
    const byEmail = await candidates({ query: '?search=pat%40add' });
    expect(byEmail.items.map((i) => i.id)).toEqual([memberId('pat')]);

    const none = await candidates({ query: '?search=zzz' });
    expect(none.body).toEqual({ items: [], hasCandidates: true });
  });

  it('ignores accents in a search', async () => {
    await person({ key: 'acc', name: 'Sílvia Conceição' });
    for (const search of ['silvia', 'S%C3%ADlvia', 'conceicao']) {
      const found = await candidates({ query: `?search=${search}` });
      expect(
        found.items.map((i) => i.id),
        search,
      ).toEqual([memberId('acc')]);
    }
  });

  it('says so when the whole Church is already in the Ministry', async () => {
    await db.delete(member).where(eq(member.id, memberId('bo')));
    for (const key of ['ada', 'eve', 'kim', 'pat', 'sid']) {
      await serves({ key, ministryId: f.worship, level: 'leader' });
    }

    const { body } = await candidates();
    expect(body).toEqual({ items: [], hasCandidates: false });
  });

  it('pages with a cursor that stays stable across equal names', async () => {
    await person({ key: 'zz2', name: 'Same Name' });
    await person({ key: 'zz1', name: 'Same Name' });

    const first = await candidates({ query: '?limit=6' });
    expect(first.items.map((i) => i.id)).toEqual([
      memberId('ada'),
      memberId('bo'),
      memberId('eve'),
      memberId('kim'),
      memberId('pat'),
      memberId('zz1'),
    ]);
    const second = await candidates({
      query: `?limit=6&cursor=${first.body.nextCursor}`,
    });
    expect(second.items.map((i) => i.id)).toEqual([
      memberId('zz2'),
      memberId('sid'),
    ]);
    expect(second.body.nextCursor).toBeUndefined();
  });

  it("refuses a malformed cursor and the members list's cursor", async () => {
    for (const cursor of [
      'nope!',
      encodeMinistryPersonCursor({ scope: 'members', name: 'A', id: 'm-1' }),
    ]) {
      const { res } = await candidates({ query: `?cursor=${cursor}` });
      expect(res.statusCode).toBe(422);
    }
  });
});
