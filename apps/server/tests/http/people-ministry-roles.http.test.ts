import { appConfig } from '@church/app-config';
import {
  assignment,
  availabilityAsk,
  availabilityCheck,
  identityAudit,
  member,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  role,
  unavailableShift,
  volunteer as volunteerTable,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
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
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { DbMinistryRoleManager } from '@/modules/core/application/db-ministry-role-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { DbAvailabilityCheckManager } from '@/modules/scheduling/application/db-availability-check-manager';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleSchedulingArchiveBlockers } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-archive-blockers';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  type AssignmentStatus,
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
  type EventStatus,
  type SeededCycleLifecycle,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildConfirmedAvailabilityCheck,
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
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import { createSchedulingManagers } from '@/tests/test-support/scheduling-schedule.helpers';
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
const CHURCH_A = '95555555-5555-4555-8555-555555555555';
const CHURCH_B = '96666666-6666-4666-8666-666666666666';
const NOW = '2026-11-03T12:00:00.000Z';
const USER_HEADER = 'x-test-user';

let app: FastifyTypedInstance;
let roleManager: DbMinistryRoleManager;
const notifications = createChurchNotificationsSpy();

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
  const unitOfWork = new DrizzleUnitOfWork({ db });
  const churchAccessRepository = new DrizzleChurchAccessRepository({ db });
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
      config: appConfig,
      grantableRoles: ['admin', 'finance'],
    }),
    churchAccessManager: new DbChurchAccessManager({
      authorityManager,
      churchAccessRepository,
      unitOfWork,
      grantableRoles: ['admin', 'finance'],
    }),
    ownershipTransferManager: {} as never,
    ministryMembershipManager: new DbMinistryMembershipManager({
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      authorityManager,
      churchAccessRepository,
      membershipRepository: new DrizzleMinistryMembershipRepository({ db }),
      roleRepository: new DrizzleRoleRepository({ db }),
      membershipChanges: buildDrizzleMembershipChanges({ db, notifications }),
      notifications,
      undoWindows: new UndoWindows({
        outboxRepository: new DrizzleOutboxRepository({ db }),
        config: appConfig,
      }),
      unitOfWork,
    }),
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: appConfig,
  });
  roleManager = new DbMinistryRoleManager({
    ministryRepository: new DrizzleMinistryRepository({
      db,
      reviewAnswers: [],
    }),
    roleRepository: new DrizzleRoleRepository({ db }),
    unitOfWork,
    archiveBlockerAnswers: [new DrizzleSchedulingArchiveBlockers({ db })],
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    churchAccessRepository,
  });
  const scheduling = createSchedulingManagers();
  // The Assign board's own authority is not under test here; its qualification locking is.
  const assign = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...scheduling.participationModules,
    assignmentManager: scheduling.assignmentManager,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: {
      decideMinistryPermission: async () => ({ allowed: true }),
      decidePermissionAnywhere: async () => ({ allowed: true }),
    } as never,
    schedulingAuthority: {
      decideParticipationPermission: async () => ({ allowed: true }),
      decideShiftPermission: async () => ({ allowed: true }),
    },
    config: appConfig,
  });
  // The Volunteer's own check links and the leader's Ask/Remind, behind the same stubbed area gate.
  const volunteer = new VolunteerSchedulingController({
    authorityGuard: {
      decidePermissionAnywhere: async () => ({ allowed: true }),
      decidePermission: async () => ({ allowed: true }),
    } as never,
    sessionGateway: testSessionGateway(),
    volunteerManager: scheduling.volunteerManager,
    activeChurchResolver: activeChurchResolver as never,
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
      ministryRepository: new DrizzleMinistryRepository({
        db,
        reviewAnswers: [],
      }),
      churchRepository: new DrizzleChurchRepository({ db }),
      availabilityOpener: buildDrizzleAvailabilityOpener({ db }),
      notifications,
      unitOfWork,
      config: appConfig,
    }),
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: {
      decidePermissionAnywhere: async () => ({ allowed: true }),
      decideMinistryPermission: async () => ({ allowed: true }),
    } as never,
    schedulingAuthority: {} as never,
  });
  await app.register(
    async (instance) => {
      for (const routes of [controller, assign, volunteer, prepare]) {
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

const memberId = (key: string, church = CHURCH_A) =>
  `m-${key}-${church.slice(0, 2)}`;

interface PersonInput {
  key: string;
  church?: string;
  access?: 'admin' | 'member';
}

async function person({
  key,
  church = CHURCH_A,
  access = 'member',
}: PersonInput) {
  await buildUser({
    db,
    id: key,
    name: key,
    email: `${key}@roles.test`,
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
  roleIds: string[];
  church?: string;
}

/** Ministry Membership ids by `${person}:${ministry}`. */
const memberships = new Map<string, string>();
const volunteers = new Map<string, string>();

async function serves({
  key,
  ministryId,
  level,
  roleIds,
  church = CHURCH_A,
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
    roleIds,
  });
  memberships.set(`${key}:${ministryId}`, membership.id);
  return membership.id;
}

interface Fixture {
  worship: string;
  kids: string;
  vocals: string;
  guitar: string;
  /** Archived; held by val. */
  keys: string;
  /** Archived; held by nobody. */
  drums: string;
  /** Active, needed by no Shift: what a volunteer keeps when dropping a used Role. */
  bass: string;
  teacher: string;
  foreignRole: string;
}

let f: Fixture;

beforeEach(async () => {
  vi.resetAllMocks();
  memberships.clear();
  volunteers.clear();
  cycleId = undefined;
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
    slug: 'roles-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db,
    id: CHURCH_B,
    name: 'B',
    slug: 'roles-b',
    timezone: 'UTC',
  });
  const worship = (
    await buildMinistry({ db, churchId: CHURCH_A, name: 'Worship' })
  ).id;
  const kids = (await buildMinistry({ db, churchId: CHURCH_A, name: 'Kids' }))
    .id;
  const bMinistry = (
    await buildMinistry({ db, churchId: CHURCH_B, name: 'B Worship' })
  ).id;
  const newRole = async (ministryId: string, name: string, church = CHURCH_A) =>
    (await buildRole({ db, churchId: church, ministryId, name })).id;
  f = {
    worship,
    kids,
    vocals: await newRole(worship, 'Vocals'),
    guitar: await newRole(worship, 'Guitar'),
    keys: await newRole(worship, 'Keys'),
    drums: await newRole(worship, 'Drums'),
    bass: await newRole(worship, 'Bass'),
    teacher: await newRole(kids, 'Teacher'),
    foreignRole: await newRole(bMinistry, 'Foreign', CHURCH_B),
  };
  for (const key of ['ada', 'lea', 'pia', 'val', 'kim', 'ord']) {
    await person({ key, access: key === 'ada' ? 'admin' : 'member' });
  }
  // ada: admin without a Volunteer profile. lea: Worship leader with no Roles.
  await serves({
    key: 'lea',
    ministryId: worship,
    level: 'leader',
    roleIds: [],
  });
  await serves({
    key: 'pia',
    ministryId: worship,
    level: 'leader',
    roleIds: [f.vocals],
  });
  await serves({
    key: 'val',
    ministryId: worship,
    level: 'volunteer',
    roleIds: [f.vocals, f.keys],
  });
  // kim leads Kids and only volunteers in Worship.
  await serves({
    key: 'kim',
    ministryId: kids,
    level: 'leader',
    roleIds: [f.teacher],
  });
  await serves({
    key: 'kim',
    ministryId: worship,
    level: 'volunteer',
    roleIds: [f.guitar],
  });
  await db
    .update(role)
    .set({ archivedAt: new Date('2026-10-01T00:00:00.000Z') })
    .where(sql`${role.id} in (${f.keys}, ${f.drums})`);
});

afterEach(() => {
  resetClock();
});

interface EditInput {
  as?: string;
  member: string;
  membership: string;
  roleIds: unknown;
  locale?: string;
}

function editRoles({ as, member, membership, roleIds, locale }: EditInput) {
  return app.inject({
    method: 'PUT',
    url: `/api/v1/people/${memberId(member)}/ministry-memberships/${membership}/roles`,
    headers: as ? { [USER_HEADER]: as } : {},
    cookies: locale ? { [testLocale.localeCookieName]: locale } : {},
    payload: { roleIds },
  });
}

async function heldRoles(membershipId: string) {
  const rows = await db
    .select({ roleId: ministryMembershipRole.roleId })
    .from(ministryMembershipRole)
    .where(eq(ministryMembershipRole.ministryMembershipId, membershipId));
  return rows.map((row) => row.roleId).sort();
}

// Audits are read in the order they were written; a bare select has no order.
const audits = () =>
  db.select().from(identityAudit).orderBy(asc(identityAudit.timestamp));

interface ServiceInput {
  key?: string;
  roleId: string;
  title: string;
  eventStart: string;
  eventEnd: string;
  /** Defaults to the whole Event. */
  shiftStart?: string;
  shiftEnd?: string;
  status?: AssignmentStatus;
  eventStatus?: EventStatus;
  sectorName?: string;
}

let cycleId: string | undefined;

/** A Worship Shift needing one Role on its own Event: Event → block → participation → Shift → requirement. */
async function openShift({
  roleId,
  title,
  eventStart,
  eventEnd,
  shiftStart = eventStart,
  shiftEnd = eventEnd,
  eventStatus = 'scheduled',
  sectorName = 'Stage',
}: ServiceInput) {
  cycleId ??= (
    await buildCycle({
      db,
      churchId: CHURCH_A,
      name: 'Novembro',
      startDate: '2026-11-01' as never,
      endDate: '2026-11-30' as never,
      state: 'open',
    })
  ).id;
  const at = (value: string) => parseInstant({ value });
  const event = await buildEvent({
    db,
    churchId: CHURCH_A,
    cycleId,
    title,
    start: at(eventStart),
    end: at(eventEnd),
    status: eventStatus,
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH_A,
    eventId: event.id,
    start: at(eventStart),
    end: at(eventEnd),
  });
  const participation = await buildMinistryParticipation({
    db,
    churchId: CHURCH_A,
    ministryId: f.worship,
    eventId: event.id,
    state: 'published',
    eventTimeBlockIds: [block.id],
  });
  const shift = await buildShift({
    db,
    churchId: CHURCH_A,
    participationId: participation.id,
    eventTimeBlockId: block.id,
    start: at(shiftStart),
    end: at(shiftEnd),
  });
  const sector = await buildSector({
    db,
    churchId: CHURCH_A,
    ministryId: f.worship,
    name: `${sectorName} ${title}`,
  });
  const requirement = await buildShiftRequirement({
    db,
    churchId: CHURCH_A,
    participationId: participation.id,
    shiftId: shift.id,
    roleId,
    sectorId: sector.id,
    peopleNeeded: 2,
  });
  return { event, block, participation, shift, sector, requirement };
}

/** One Worship Assignment on its own Event, returned in the blocker shape (less the Role name). */
async function service(input: ServiceInput) {
  const {
    key = 'val',
    roleId,
    title,
    eventStart,
    eventEnd,
    shiftStart = eventStart,
    shiftEnd = eventEnd,
    status = 'pending',
  } = input;
  const { event, block, participation, shift, sector, requirement } =
    await openShift(input);
  const assignment = await buildAssignment({
    db,
    churchId: CHURCH_A,
    participationId: participation.id,
    shiftId: shift.id,
    volunteerId: volunteers.get(`${key}:${CHURCH_A}`) ?? '',
    roleId,
    shiftRequirementId: requirement.id,
    status,
  });
  return {
    assignmentId: assignment.id,
    eventId: event.id,
    eventTitle: title,
    eventTimeBlockId: block.id,
    shiftId: shift.id,
    shiftStart: new Date(shiftStart).toISOString(),
    shiftEnd: new Date(shiftEnd).toISOString(),
    roleId,
    sectorId: sector.id,
    sectorName: sector.name,
    ministryId: f.worship,
    cycleId,
  };
}
const valWorship = () => memberships.get(`val:${f.worship}`) ?? '';

interface HolderInput {
  /** Run while the holder keeps its locks; each started request must reach a lock before the next. */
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

describe('PUT /people/:memberId/ministry-memberships/:membershipId/roles', () => {
  it('lets an admin without a Volunteer profile add a Role, recording one subject-attributed audit', async () => {
    const res = await editRoles({
      as: 'ada',
      member: 'val',
      membership: valWorship(),
      roleIds: [f.vocals, f.keys, f.guitar],
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('val'),
      membershipId: valWorship(),
      ministryAccessLevel: 'volunteer',
      roles: [
        { id: f.guitar, name: 'Guitar', archived: false },
        { id: f.keys, name: 'Keys', archived: true },
        { id: f.vocals, name: 'Vocals', archived: false },
      ],
      changed: true,
    });
    expect(await heldRoles(valWorship())).toEqual(
      [f.vocals, f.keys, f.guitar].sort(),
    );
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'val',
      action: 'ministry_roles_changed',
      ministryInvitationId: null,
      details: {
        churchMembershipId: memberId('val'),
        ministryMembershipId: valWorship(),
        ministryId: f.worship,
        beforeRoleIds: [f.vocals, f.keys].sort(),
        afterRoleIds: [f.vocals, f.keys, f.guitar].sort(),
      },
      timestamp: new Date(NOW),
    });
    expect(rows[0]?.correlationId.length).toBeGreaterThan(0);
  });

  describe('authority and scope', () => {
    const ws = (key: string) => memberships.get(`${key}:${f.worship}`) ?? '';

    it('lets a leader edit a volunteer-level member of their Ministry and their own Roles, even to none', async () => {
      const volunteer = await editRoles({
        as: 'lea',
        member: 'val',
        membership: ws('val'),
        roleIds: [f.vocals],
      });
      expect(volunteer.statusCode).toBe(200);
      expect(await heldRoles(ws('val'))).toEqual([f.vocals]);

      const own = await editRoles({
        as: 'lea',
        member: 'lea',
        membership: ws('lea'),
        roleIds: [f.guitar],
      });
      expect(own.statusCode).toBe(200);
      const none = await editRoles({
        as: 'lea',
        member: 'lea',
        membership: ws('lea'),
        roleIds: [],
      });
      expect(none.statusCode).toBe(200);
      expect(none.json()).toMatchObject({ roles: [], changed: true });
      expect(await audits()).toHaveLength(3);
    });

    it('lets an admin edit a leader’s Roles', async () => {
      const res = await editRoles({
        as: 'ada',
        member: 'pia',
        membership: ws('pia'),
        roleIds: [],
      });
      expect(res.statusCode).toBe(200);
      expect(await heldRoles(ws('pia'))).toEqual([]);
    });

    it('keeps a peer leader’s Roles read-only for another leader', async () => {
      const res = await editRoles({
        as: 'lea',
        member: 'pia',
        membership: ws('pia'),
        roleIds: [f.vocals, f.guitar],
        locale: 'en',
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({
        error: 'FORBIDDEN',
        message: m.error_forbidden({}, { locale: 'en' }),
      });
      expect(await heldRoles(ws('pia'))).toEqual([f.vocals]);
    });

    it('hides a Ministry the caller only volunteers in or does not lead', async () => {
      // kim leads Kids; Worship is outside their management scope, their own membership included.
      for (const target of ['val', 'kim']) {
        const res = await editRoles({
          as: 'kim',
          member: target,
          membership: ws(target),
          roleIds: [f.vocals, f.guitar],
        });
        expect(res.statusCode, target).toBe(404);
        expect(res.json().error).toBe('NOT_FOUND');
      }
      expect(await audits()).toEqual([]);
    });

    it('refuses a member without People capability before any lookup, and an anonymous caller', async () => {
      for (const membership of [
        ws('val'),
        '00000000-0000-4000-8000-000000000000',
      ]) {
        const res = await editRoles({
          as: 'ord',
          member: 'val',
          membership,
          roleIds: [f.vocals],
        });
        expect(res.statusCode).toBe(403);
      }
      const anonymous = await editRoles({
        member: 'val',
        membership: ws('val'),
        roleIds: [f.vocals],
      });
      expect(anonymous.statusCode).toBe(401);
    });

    it('answers one 404 for a missing, mismatched, other-Church or retired target', async () => {
      // One active Volunteer profile per User, so Church B has its own member.
      await person({ key: 'bea', church: CHURCH_B });
      const bMinistry = (
        await buildMinistry({ db, churchId: CHURCH_B, name: 'B Kids' })
      ).id;
      const valB = await serves({
        key: 'bea',
        ministryId: bMinistry,
        level: 'volunteer',
        roleIds: [f.foreignRole],
        church: CHURCH_B,
      });
      await person({ key: 'rex' });
      const rex = await buildVolunteer({
        db,
        churchId: CHURCH_A,
        userId: 'rex',
        leftAt: parseInstant({ value: '2026-10-01T00:00:00.000Z' }),
      });
      const retired = (
        await buildMinistryMembership({
          db,
          churchId: CHURCH_A,
          volunteerId: rex.id,
          ministryId: f.worship,
          ministryAccessLevel: 'volunteer',
          roleIds: [f.vocals],
        })
      ).id;

      const targets = [
        { member: 'val', membership: '00000000-0000-4000-8000-000000000000' },
        { member: 'val', membership: ws('pia') },
        { member: 'val', membership: valB },
        { member: 'nobody', membership: ws('val') },
        { member: 'rex', membership: retired },
      ];
      for (const target of targets) {
        const res = await editRoles({
          as: 'ada',
          ...target,
          roleIds: [f.vocals, f.guitar],
        });
        expect(res.statusCode, JSON.stringify(target)).toBe(404);
        expect(res.json().error).toBe('NOT_FOUND');
      }
      // A malformed id fails validation (#1221).
      const malformed = await editRoles({
        as: 'ada',
        member: 'val',
        membership: 'not-a-uuid',
        roleIds: [f.vocals, f.guitar],
      });
      expect(malformed.statusCode).toBe(422);
      expect(malformed.json().error).toBe('VALIDATION_ERROR');
      expect(await heldRoles(valB)).toEqual([f.foreignRole]);
      expect(await audits()).toEqual([]);
    });

    it('refuses an ended membership as inactive to an admin only, and hides it from every leader', async () => {
      await db
        .update(ministryMembership)
        .set({ status: 'inactive', leftAt: new Date('2026-10-01T00:00:00Z') })
        .where(eq(ministryMembership.id, ws('val')));

      const admin = await editRoles({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        roleIds: [f.vocals],
        locale: 'en',
      });
      expect(admin.statusCode).toBe(409);
      expect(admin.json()).toEqual({
        error: 'MINISTRY_MEMBERSHIP_INACTIVE',
        message: m.error_ministry_membership_inactive({}, { locale: 'en' }),
      });
      // lea leads Worship, kim only Kids: once ended, the membership is hidden from both.
      for (const leader of ['lea', 'kim']) {
        const hidden = await editRoles({
          as: leader,
          member: 'val',
          membership: ws('val'),
          roleIds: [f.vocals],
        });
        expect(hidden.statusCode, leader).toBe(404);
      }
      expect(await heldRoles(ws('val'))).toEqual([f.vocals, f.keys].sort());
      expect(await audits()).toEqual([]);
    });
  });

  describe('the complete Role set', () => {
    it('treats the same set in another order with duplicates as a no-op without an audit', async () => {
      const res = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.keys, f.vocals, f.keys],
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ changed: false });
      expect(res.json().roles.map((r: { id: string }) => r.id)).toEqual([
        f.keys,
        f.vocals,
      ]);
      expect(await audits()).toEqual([]);
    });

    it('refuses keeping only a held archived Role, lets it be removed, and never grants it again', async () => {
      const keepArchivedOnly = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.keys],
      });
      expect(keepArchivedOnly.statusCode).toBe(409);
      expect(keepArchivedOnly.json().error).toBe('MINISTRY_ROLE_REQUIRED');
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
      const removeArchived = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.guitar],
      });
      expect(removeArchived.statusCode).toBe(200);
      expect(await heldRoles(valWorship())).toEqual([f.guitar]);

      const regrant = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.guitar, f.keys],
        locale: 'en',
      });
      expect(regrant.statusCode).toBe(422);
      expect(regrant.json()).toEqual({
        error: 'INVALID_MINISTRY_ROLE',
        message: m.error_invalid_ministry_role({}, { locale: 'en' }),
      });
      expect(await heldRoles(valWorship())).toEqual([f.guitar]);
      expect(await audits()).toHaveLength(1);
    });

    it('refuses an archived, other-Ministry, other-Church or unknown Role without naming it', async () => {
      for (const roleId of [
        f.drums,
        f.teacher,
        f.foreignRole,
        '00000000-0000-4000-8000-000000000000',
      ]) {
        const res = await editRoles({
          as: 'ada',
          member: 'val',
          membership: valWorship(),
          roleIds: [f.vocals, f.keys, roleId],
        });
        expect(res.statusCode, roleId).toBe(422);
        expect(Object.keys(res.json()).sort()).toEqual(['error', 'message']);
        expect(res.json().error).toBe('INVALID_MINISTRY_ROLE');
      }
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
      expect(await audits()).toEqual([]);
    });

    it('keeps a volunteer-level member on at least one Role, in the request locale', async () => {
      const res = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [],
        locale: 'pt-BR',
      });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({
        error: 'MINISTRY_ROLE_REQUIRED',
        message: m.error_ministry_role_required({}, { locale: 'pt-BR' }),
      });
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
    });

    it('rejects a malformed body through the validation path', async () => {
      for (const roleIds of [undefined, 'x', ['not-a-uuid'], [42]]) {
        const res = await editRoles({
          as: 'ada',
          member: 'val',
          membership: valWorship(),
          roleIds,
        });
        expect(res.statusCode, JSON.stringify(roleIds)).toBe(422);
        expect(res.json().error).toBe('VALIDATION_ERROR');
      }
      expect(await audits()).toEqual([]);
    });
  });

  describe('the upcoming-Assignment guard', () => {
    it('refuses removing used Roles with every unique blocker, ordered by Shift start, and changes nothing', async () => {
      const later = await service({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
        status: 'draft',
      });
      const archivedRole = await service({
        roleId: f.keys,
        title: 'Ensaio',
        eventStart: '2026-11-10T19:00:00.000Z',
        eventEnd: '2026-11-10T21:00:00.000Z',
        status: 'pending',
      });
      // A running multi-day Event protects its already-ended Shift.
      const running = await service({
        roleId: f.vocals,
        title: 'Retiro',
        eventStart: '2026-11-02T08:00:00.000Z',
        eventEnd: '2026-11-04T18:00:00.000Z',
        shiftStart: '2026-11-02T08:00:00.000Z',
        shiftEnd: '2026-11-02T12:00:00.000Z',
      });
      const notBlocking: ServiceInput[] = [
        // Ends exactly now: past.
        {
          roleId: f.vocals,
          title: 'Manhã',
          eventStart: '2026-11-03T09:00:00.000Z',
          eventEnd: NOW,
        },
        {
          roleId: f.vocals,
          title: 'Ontem',
          eventStart: '2026-11-02T09:00:00.000Z',
          eventEnd: '2026-11-02T11:00:00.000Z',
        },
        {
          roleId: f.vocals,
          title: 'Recusada',
          eventStart: '2026-11-20T09:00:00.000Z',
          eventEnd: '2026-11-20T11:00:00.000Z',
          status: 'cancelled',
        },
        {
          roleId: f.vocals,
          title: 'Retirada',
          eventStart: '2026-11-21T09:00:00.000Z',
          eventEnd: '2026-11-21T11:00:00.000Z',
          status: 'cancelled',
        },
        {
          roleId: f.vocals,
          title: 'Cancelado',
          eventStart: '2026-11-22T09:00:00.000Z',
          eventEnd: '2026-11-22T11:00:00.000Z',
          eventStatus: 'cancelled',
        },
        // Another Volunteer's Assignment for the same Role.
        {
          key: 'pia',
          roleId: f.vocals,
          title: 'Outro',
          eventStart: '2026-11-23T09:00:00.000Z',
          eventEnd: '2026-11-23T11:00:00.000Z',
        },
      ];
      for (const input of notBlocking) await service(input);

      const res = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.guitar],
        locale: 'en',
      });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({
        error: 'UPCOMING_ASSIGNMENTS',
        message: m.error_upcoming_assignments({}, { locale: 'en' }),
        assignments: [
          { ...running, roleName: 'Vocals' },
          { ...archivedRole, roleName: 'Keys' },
          { ...later, roleName: 'Vocals' },
        ],
      });
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
      expect(await audits()).toEqual([]);
    });

    it('allows additions and removals of unused Roles beside an Assignment on an unchanged Role', async () => {
      await service({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });

      const res = await editRoles({
        as: 'lea',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.vocals, f.guitar],
      });

      expect(res.statusCode).toBe(200);
      expect(await heldRoles(valWorship())).toEqual(
        [f.vocals, f.guitar].sort(),
      );
    });
  });

  it('rolls the Role change back when its audit cannot be written', async () => {
    await db.execute(sql`
      CREATE OR REPLACE FUNCTION test_fail_roles_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$
    `);
    await db.execute(sql`
      CREATE TRIGGER test_fail_roles_audit BEFORE INSERT ON identity_audit
      FOR EACH ROW WHEN (NEW.action = 'ministry_roles_changed')
      EXECUTE FUNCTION test_fail_roles_audit()
    `);
    try {
      const res = await editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.guitar],
      });
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      await db.execute(
        sql`DROP TRIGGER test_fail_roles_audit ON identity_audit`,
      );
      await db.execute(sql`DROP FUNCTION test_fail_roles_audit()`);
    }
    expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
    expect(await audits()).toEqual([]);
  });

  describe('when writes overlap', () => {
    const lockMembership = () =>
      `SELECT id FROM ministry_membership WHERE id = '${valWorship()}' FOR NO KEY UPDATE`;
    const lockChurch = `SELECT id FROM church WHERE id = '${CHURCH_A}' FOR NO KEY UPDATE`;

    interface AssignInput {
      shiftId: string;
      shiftRequirementId: string;
    }

    const assignVal = ({ shiftId, shiftRequirementId }: AssignInput) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/assign/shifts/${shiftId}/assignments`,
        headers: { [USER_HEADER]: 'lea' },
        payload: {
          volunteerId: volunteers.get(`val:${CHURCH_A}`),
          shiftRequirementId,
        },
      });

    const culto = () =>
      openShift({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });

    const dropVocals = () =>
      editRoles({
        as: 'ada',
        member: 'val',
        membership: valWorship(),
        roleIds: [f.keys, f.bass],
      });

    it('serializes concurrent Role edits so each audit starts from the previous result', async () => {
      const [first, second] = (await holding({
        lock: lockChurch,
        steps: [
          () =>
            editRoles({
              as: 'ada',
              member: 'val',
              membership: valWorship(),
              roleIds: [f.vocals, f.keys, f.guitar],
            }),
          () =>
            editRoles({
              as: 'lea',
              member: 'val',
              membership: valWorship(),
              roleIds: [f.vocals],
            }),
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect([first?.statusCode, second?.statusCode]).toEqual([200, 200]);
      // lea's complete set wins as the later write: guitar and keys removed.
      expect(await heldRoles(valWorship())).toEqual([f.vocals]);
      const rows = await audits();
      const [ada, lea] = [
        rows.find((row) => row.actorId === 'ada'),
        rows.find((row) => row.actorId === 'lea'),
      ];
      expect(lea?.details).toMatchObject({
        beforeRoleIds: (ada?.details as { afterRoleIds: string[] })
          .afterRoleIds,
        afterRoleIds: [f.vocals],
      });
    });

    it('refuses the removal when an Assignment needing the Role commits first', async () => {
      const { shift, requirement } = await culto();

      const [created, edited] = (await holding({
        lock: lockMembership(),
        steps: [
          () =>
            assignVal({
              shiftId: shift.id,
              shiftRequirementId: requirement.id,
            }),
          dropVocals,
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect(created?.statusCode).toBe(201);
      expect(created?.json().warnings).toEqual([]);
      expect(edited?.statusCode).toBe(409);
      expect(edited?.json().assignments).toEqual([
        expect.objectContaining({
          assignmentId: created?.json().assignment.id,
          roleId: f.vocals,
        }),
      ]);
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
    });

    it('rechecks qualification after the removal commits first, so the Assignment is no longer qualified', async () => {
      const { shift, requirement } = await culto();

      const [edited, created] = (await holding({
        lock: lockMembership(),
        steps: [
          dropVocals,
          () =>
            assignVal({
              shiftId: shift.id,
              shiftRequirementId: requirement.id,
            }),
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect(edited?.statusCode).toBe(200);
      expect(await heldRoles(valWorship())).toEqual([f.bass, f.keys].sort());
      expect(created?.statusCode).toBe(409);
      expect(created?.json()).toMatchObject({
        error: 'HARD_CONSTRAINT_VIOLATION',
        reason: 'NOT_QUALIFIED',
      });
    });

    it('refuses the removal when a reassignment to the Volunteer commits first', async () => {
      const kimsTurn = await service({
        key: 'kim',
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });

      const [reassigned, edited] = (await holding({
        lock: lockMembership(),
        steps: [
          () =>
            app.inject({
              method: 'PATCH',
              url: `/api/v1/assign/assignments/${kimsTurn.assignmentId}/reassign`,
              headers: { [USER_HEADER]: 'lea' },
              payload: { volunteerId: volunteers.get(`val:${CHURCH_A}`) },
            }),
          dropVocals,
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect(reassigned?.statusCode).toBe(200);
      expect(edited?.statusCode).toBe(409);
      expect(edited?.json().assignments).toHaveLength(1);
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
    });

    it('never grants a Role a concurrent archive retired first, and keeps one granted first as a held archived Role', async () => {
      const archiveGuitar = () =>
        roleManager.archive({
          churchId: ChurchId.from(CHURCH_A),
          ministryId: MinistryId.from(f.worship),
          roleId: RoleId.from(f.guitar),
        });
      const grantGuitar = () =>
        editRoles({
          as: 'ada',
          member: 'val',
          membership: valWorship(),
          roleIds: [f.vocals, f.keys, f.guitar],
        });
      const lockGuitar = `SELECT id FROM role WHERE id = '${f.guitar}' FOR UPDATE`;

      const [, refused] = (await holding({
        lock: lockGuitar,
        steps: [archiveGuitar, grantGuitar],
      })) as Awaited<ReturnType<typeof editRoles>>[];
      expect(refused?.statusCode).toBe(422);
      expect(refused?.json().error).toBe('INVALID_MINISTRY_ROLE');
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());

      // kim's guitar Role is a fresh active one granted before its archive.
      const piano = (
        await buildRole({
          db,
          churchId: CHURCH_A,
          ministryId: f.worship,
          name: 'Piano',
        })
      ).id;
      const [granted] = (await holding({
        lock: `SELECT id FROM role WHERE id = '${piano}' FOR UPDATE`,
        steps: [
          () =>
            editRoles({
              as: 'ada',
              member: 'val',
              membership: valWorship(),
              roleIds: [f.vocals, f.keys, piano],
            }),
          () =>
            roleManager.archive({
              churchId: ChurchId.from(CHURCH_A),
              ministryId: MinistryId.from(f.worship),
              roleId: RoleId.from(piano),
            }),
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];
      expect(granted?.statusCode).toBe(200);
      const [archived] = await db
        .select({ archivedAt: role.archivedAt })
        .from(role)
        .where(and(eq(role.id, piano)));
      expect(archived?.archivedAt).not.toBeNull();
      expect(await heldRoles(valWorship())).toContain(piano);
    });

    it('stops a leader whose leadership ended while their edit waited', async () => {
      const [, edited] = (await holding({
        lock: lockChurch,
        steps: [
          // Stands in for a level change: the same Church lock, then the demotion.
          async () => {
            const client = new pg.Client({
              connectionString: getIntegrationDatabaseUrl(),
            });
            await client.connect();
            try {
              await client.query('BEGIN');
              await client.query(lockChurch);
              await client.query(
                `DELETE FROM access_grant WHERE user_id = 'lea' AND ministry_id = $1`,
                [f.worship],
              );
              await client.query('COMMIT');
            } finally {
              await client.end();
            }
          },
          () =>
            editRoles({
              as: 'lea',
              member: 'val',
              membership: valWorship(),
              roleIds: [f.vocals, f.keys, f.guitar],
            }),
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect(edited?.statusCode).toBe(404);
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
      expect(await audits()).toEqual([]);
    });

    it('stops an admin whose Church access was removed while their change waited', async () => {
      await person({ key: 'ben', access: 'admin' });
      const [demoted, changed] = (await holding({
        lock: lockChurch,
        steps: [
          () =>
            app.inject({
              method: 'DELETE',
              url: `/api/v1/people/${memberId('ben')}/access-roles`,
              headers: { [USER_HEADER]: 'ada' },
              payload: { role: 'admin', ministryId: null },
            }),
          () =>
            changeAccess({
              as: 'ben',
              member: 'val',
              membership: valWorship(),
              accessLevel: 'leader',
            }),
        ],
      })) as Awaited<ReturnType<typeof changeAccess>>[];

      expect(demoted?.statusCode).toBe(200);
      expect(changed?.statusCode).toBe(404);
      expect(await levelOf(valWorship())).toBe('volunteer');
    });

    it('stops an admin whose Church access was removed while their edit waited', async () => {
      await person({ key: 'ben', access: 'admin' });
      const [demoted, edited] = (await holding({
        lock: lockChurch,
        steps: [
          () =>
            app.inject({
              method: 'DELETE',
              url: `/api/v1/people/${memberId('ben')}/access-roles`,
              headers: { [USER_HEADER]: 'ada' },
              payload: { role: 'admin', ministryId: null },
            }),
          () =>
            editRoles({
              as: 'ben',
              member: 'val',
              membership: valWorship(),
              roleIds: [f.vocals, f.keys, f.guitar],
            }),
        ],
      })) as Awaited<ReturnType<typeof editRoles>>[];

      expect(demoted?.statusCode).toBe(200);
      expect(edited?.statusCode).toBe(404);
      expect(await heldRoles(valWorship())).toEqual([f.vocals, f.keys].sort());
    });
  });
});

describe('GET /people/:memberId Edit Roles hints', () => {
  interface HintsInput {
    as: string;
    target: string;
  }

  async function hints({ as, target }: HintsInput) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${memberId(target)}`,
      headers: { [USER_HEADER]: as },
    });
    expect(res.statusCode).toBe(200);
    return Object.fromEntries(
      res
        .json()
        .ministries.map(
          (card: { ministryName: string; canEditRoles: boolean }) => [
            card.ministryName,
            card.canEditRoles,
          ],
        ),
    );
  }

  it('shows the level hint to admins only', async () => {
    const level = async (as: string, target: string) =>
      (
        await app.inject({
          method: 'GET',
          url: `/api/v1/people/${memberId(target)}`,
          headers: { [USER_HEADER]: as },
        })
      )
        .json()
        .ministries.map(
          (c: { canChangeMinistryAccess: boolean }) =>
            c.canChangeMinistryAccess,
        );
    expect(await level('ada', 'kim')).toEqual([true, true]);
    expect(await level('lea', 'val')).toEqual([false]);
    expect(await level('lea', 'lea')).toEqual([false]);
  });

  it('derives each card’s hint from the same target-aware rules as the mutation', async () => {
    expect(await hints({ as: 'ada', target: 'kim' })).toEqual({
      Kids: true,
      Worship: true,
    });
    expect(await hints({ as: 'ada', target: 'pia' })).toEqual({
      Worship: true,
    });
    expect(await hints({ as: 'lea', target: 'val' })).toEqual({
      Worship: true,
    });
    expect(await hints({ as: 'lea', target: 'lea' })).toEqual({
      Worship: true,
    });
    expect(await hints({ as: 'lea', target: 'pia' })).toEqual({
      Worship: false,
    });
    // kim leads only Kids, so only that card is visible, and it is their own.
    expect(await hints({ as: 'kim', target: 'kim' })).toEqual({ Kids: true });
  });

  it('offers Remove from Ministry only where the removal rules allow it', async () => {
    const removable = async ({ as, target }: HintsInput) => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/people/${memberId(target)}`,
        headers: { [USER_HEADER]: as },
      });
      return Object.fromEntries(
        res
          .json()
          .ministries.map(
            (card: { ministryName: string; canEndMembership: boolean }) => [
              card.ministryName,
              card.canEndMembership,
            ],
          ),
      );
    };
    expect(await removable({ as: 'ada', target: 'kim' })).toEqual({
      Kids: true,
      Worship: true,
    });
    expect(await removable({ as: 'lea', target: 'val' })).toEqual({
      Worship: true,
    });
    // Leaders never remove a leader, themselves included.
    expect(await removable({ as: 'lea', target: 'lea' })).toEqual({
      Worship: false,
    });
    expect(await removable({ as: 'lea', target: 'pia' })).toEqual({
      Worship: false,
    });
  });
});

interface ChangeAccessInput {
  as?: string;
  member: string;
  membership: string;
  accessLevel: unknown;
  roleIds?: unknown;
  locale?: string;
}

function changeAccess({
  as,
  member,
  membership,
  accessLevel,
  roleIds,
  locale,
}: ChangeAccessInput) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/people/${memberId(member)}/ministry-memberships/${membership}/access`,
    headers: as ? { [USER_HEADER]: as } : {},
    cookies: locale ? { [testLocale.localeCookieName]: locale } : {},
    payload: roleIds === undefined ? { accessLevel } : { accessLevel, roleIds },
  });
}

const levelOf = async (membershipId: string) =>
  (
    await db
      .select({ level: storedMinistryLevel })
      .from(ministryMembership)
      .where(eq(ministryMembership.id, membershipId))
  )[0]?.level;

describe('PATCH /people/:memberId/ministry-memberships/:membershipId/access', () => {
  const ws = (key: string) => memberships.get(`${key}:${f.worship}`) ?? '';

  // A leader stepping down is the one level change they may make (#1544).
  it('refuses a leader any level change of somebody else with one 403, wherever the target is', async () => {
    const targets = [
      // In the Ministry they lead: a volunteer and a peer leader.
      { member: 'val', membership: ws('val') },
      { member: 'pia', membership: ws('pia') },
      // In a Ministry they don't lead, then one that doesn't exist.
      { member: 'kim', membership: memberships.get(`kim:${f.kids}`) ?? '' },
      { member: 'val', membership: crypto.randomUUID() },
    ];
    for (const target of targets) {
      const before = await levelOf(target.membership);
      const res = await changeAccess({
        as: 'lea',
        ...target,
        accessLevel: before === 'leader' ? 'volunteer' : 'leader',
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
      expect(await levelOf(target.membership)).toBe(before);
    }
    // The body is read before the caller's permission is asked.
    const invalid = await changeAccess({
      as: 'lea',
      member: 'val',
      membership: ws('val'),
      accessLevel: 'owner',
    });
    expect(invalid.statusCode).toBe(422);
    expect(await audits()).toEqual([]);
  });

  describe('a leader stepping down', () => {
    it('is refused with no active Role and saved with one, telling nobody', async () => {
      const refused = await changeAccess({
        as: 'lea',
        member: 'lea',
        membership: ws('lea'),
        accessLevel: 'volunteer',
      });
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('MINISTRY_ROLE_REQUIRED');
      expect(await levelOf(ws('lea'))).toBe('leader');
      expect(await audits()).toEqual([]);

      const res = await changeAccess({
        as: 'lea',
        member: 'lea',
        membership: ws('lea'),
        accessLevel: 'volunteer',
        roleIds: [f.guitar],
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        ministryAccessLevel: 'volunteer',
        changed: true,
      });
      expect(await levelOf(ws('lea'))).toBe('volunteer');
      expect(await heldRoles(ws('lea'))).toEqual([f.guitar]);
      expect(await audits()).toMatchObject([
        {
          actorId: 'lea',
          subjectId: 'lea',
          action: 'ministry_access_changed',
          details: {
            beforeAccessLevel: 'leader',
            afterAccessLevel: 'volunteer',
          },
        },
      ]);
      expect(notifications.enqueue).not.toHaveBeenCalled();
    });

    it('keeps a leader who steps down from one Ministry leading another', async () => {
      const res = await changeAccess({
        as: 'kim',
        member: 'kim',
        membership: memberships.get(`kim:${f.kids}`) ?? '',
        accessLevel: 'volunteer',
      });
      expect(res.statusCode).toBe(200);
      expect(await levelOf(memberships.get(`kim:${f.kids}`) ?? '')).toBe(
        'volunteer',
      );
      expect(await levelOf(ws('kim'))).toBe('volunteer');
    });

    it('never lets a leader make themselves leader, nor change their level otherwise', async () => {
      for (const [membership, accessLevel] of [
        // Where they only volunteer.
        [ws('kim'), 'leader'],
        // Where they already lead, with other Roles.
        [memberships.get(`kim:${f.kids}`) ?? '', 'leader'],
      ] as const) {
        const before = await levelOf(membership);
        const res = await changeAccess({
          as: 'kim',
          member: 'kim',
          membership,
          accessLevel,
          roleIds: [],
        });
        expect(res.statusCode, membership).toBe(403);
        expect(await levelOf(membership)).toBe(before);
      }
      expect(await audits()).toEqual([]);
    });
  });

  it.each([
    ['the Owner', 'ada'],
    ['an Admin', 'adm'],
  ])('lets %s make themselves leader by a level change', async (_, as) => {
    await person({ key: 'adm', access: 'admin' });
    await serves({
      key: as,
      ministryId: f.kids,
      level: 'volunteer',
      roleIds: [f.teacher],
    });
    const own = memberships.get(`${as}:${f.kids}`) ?? '';

    const res = await changeAccess({
      as,
      member: as,
      membership: own,
      accessLevel: 'leader',
    });

    expect(res.statusCode).toBe(200);
    expect(await levelOf(own)).toBe('leader');
  });

  it('lets an admin without a Volunteer profile promote a volunteer, keeping Roles and recording one audit', async () => {
    const res = await changeAccess({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      accessLevel: 'leader',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('val'),
      membershipId: ws('val'),
      ministryAccessLevel: 'leader',
      roles: [
        { id: f.keys, name: 'Keys', archived: true },
        { id: f.vocals, name: 'Vocals', archived: false },
      ],
      changed: true,
    });
    expect(await heldRoles(ws('val'))).toEqual([f.vocals, f.keys].sort());
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'val',
      action: 'ministry_access_changed',
      details: {
        churchMembershipId: memberId('val'),
        ministryMembershipId: ws('val'),
        ministryId: f.worship,
        beforeAccessLevel: 'volunteer',
        afterAccessLevel: 'leader',
      },
      timestamp: new Date(NOW),
    });
    expect(rows[0]?.correlationId.length).toBeGreaterThan(0);
  });

  it('demotes a zero-Role leader only with an active Role, in one audit holding both facts', async () => {
    const refused = await changeAccess({
      as: 'ada',
      member: 'lea',
      membership: ws('lea'),
      accessLevel: 'volunteer',
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('MINISTRY_ROLE_REQUIRED');
    expect(await levelOf(ws('lea'))).toBe('leader');
    expect(await audits()).toEqual([]);

    const res = await changeAccess({
      as: 'ada',
      member: 'lea',
      membership: ws('lea'),
      accessLevel: 'volunteer',
      roleIds: [f.guitar],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ministryAccessLevel: 'volunteer',
      roles: [{ id: f.guitar, name: 'Guitar', archived: false }],
      changed: true,
    });
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'ministry_access_changed',
      details: {
        beforeAccessLevel: 'leader',
        afterAccessLevel: 'volunteer',
        beforeRoleIds: [],
        afterRoleIds: [f.guitar],
      },
    });
  });

  it('refuses a non-admin before any target lookup and hides foreign or mismatched targets from admins', async () => {
    for (const as of ['lea', 'val', 'ord']) {
      for (const membership of [
        ws('val'),
        '00000000-0000-4000-8000-000000000000',
      ]) {
        const res = await changeAccess({
          as,
          member: 'val',
          membership,
          accessLevel: 'leader',
        });
        expect(res.statusCode, `${as} ${membership}`).toBe(403);
      }
    }
    expect(
      (
        await changeAccess({
          member: 'val',
          membership: ws('val'),
          accessLevel: 'leader',
        })
      ).statusCode,
    ).toBe(401);
    // A membership of another person and a missing one read as 404 to an admin.
    for (const membership of [
      ws('pia'),
      '00000000-0000-4000-8000-000000000000',
    ]) {
      const res = await changeAccess({
        as: 'ada',
        member: 'val',
        membership,
        accessLevel: 'leader',
      });
      expect(res.statusCode, membership).toBe(404);
    }
    // A malformed id fails validation (#1221).
    const malformed = await changeAccess({
      as: 'ada',
      member: 'val',
      membership: 'nope',
      accessLevel: 'leader',
    });
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json().error).toBe('VALIDATION_ERROR');
    expect(await levelOf(ws('val'))).toBe('volunteer');
    expect(await audits()).toEqual([]);
  });

  it('answers the same state with changed:false and no audit', async () => {
    for (const [member, accessLevel, roleIds] of [
      ['lea', 'leader', undefined],
      ['val', 'volunteer', [f.keys, f.vocals, f.vocals]],
    ] as const) {
      const res = await changeAccess({
        as: 'ada',
        member,
        membership: ws(member),
        accessLevel,
        roleIds,
      });
      expect(res.statusCode, member).toBe(200);
      expect(res.json().changed).toBe(false);
    }
    expect(await audits()).toEqual([]);
  });

  it('refuses an ended membership as inactive to an admin', async () => {
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date('2026-10-01T00:00:00Z') })
      .where(eq(ministryMembership.id, ws('val')));

    const res = await changeAccess({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      accessLevel: 'leader',
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('MINISTRY_MEMBERSHIP_INACTIVE');
    expect(await levelOf(ws('val'))).toBe('volunteer');
    expect(await audits()).toEqual([]);
  });

  it('lets the last leader of a Ministry be demoted, leaving other memberships and Church access alone', async () => {
    const res = await changeAccess({
      as: 'ada',
      member: 'kim',
      membership: memberships.get(`kim:${f.kids}`) ?? '',
      accessLevel: 'volunteer',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().roles).toEqual([
      { id: f.teacher, name: 'Teacher', archived: false },
    ]);
    expect(await levelOf(ws('kim'))).toBe('volunteer');
    expect(await heldRoles(ws('kim'))).toEqual([f.guitar]);
  });

  it('needs an active Role to demote onto, not merely a held archived one', async () => {
    await person({ key: 'arc' });
    await serves({
      key: 'arc',
      ministryId: f.worship,
      level: 'leader',
      roleIds: [f.drums],
    });
    const refused = await changeAccess({
      as: 'ada',
      member: 'arc',
      membership: ws('arc'),
      accessLevel: 'volunteer',
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('MINISTRY_ROLE_REQUIRED');
    expect(await levelOf(ws('arc'))).toBe('leader');

    const ok = await changeAccess({
      as: 'ada',
      member: 'arc',
      membership: ws('arc'),
      accessLevel: 'volunteer',
      roleIds: [f.drums, f.guitar],
    });
    expect(ok.statusCode).toBe(200);
  });

  it('refuses an invalid Role selection without changing the level or Roles', async () => {
    for (const roleId of [
      f.drums,
      f.teacher,
      f.foreignRole,
      crypto.randomUUID(),
    ]) {
      const res = await changeAccess({
        as: 'ada',
        member: 'lea',
        membership: ws('lea'),
        accessLevel: 'volunteer',
        roleIds: [roleId],
      });
      expect(res.statusCode, roleId).toBe(422);
      expect(res.json().error).toBe('INVALID_MINISTRY_ROLE');
    }
    expect(await levelOf(ws('lea'))).toBe('leader');
    expect(await heldRoles(ws('lea'))).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  describe('with an upcoming Assignment', () => {
    const upcoming = () =>
      service({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });

    it('never blocks a level-only change merely because of the Assignment', async () => {
      await upcoming();
      const res = await changeAccess({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        accessLevel: 'leader',
      });
      expect(res.statusCode).toBe(200);
      expect(await levelOf(ws('val'))).toBe('leader');
    });

    it('refuses the whole level and Role operation with every blocker when a needed Role is removed', async () => {
      const blocker = await upcoming();
      const res = await changeAccess({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        accessLevel: 'leader',
        roleIds: [f.keys, f.guitar],
      });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        error: 'UPCOMING_ASSIGNMENTS',
        assignments: [{ ...blocker, roleName: 'Vocals' }],
      });
      expect(await levelOf(ws('val'))).toBe('volunteer');
      expect(await heldRoles(ws('val'))).toEqual([f.vocals, f.keys].sort());
      expect(await audits()).toEqual([]);
    });
  });

  it('rolls the level and Roles back together when the audit cannot be written', async () => {
    await db.execute(sql`
      CREATE OR REPLACE FUNCTION test_fail_access_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$
    `);
    await db.execute(sql`
      CREATE TRIGGER test_fail_access_audit BEFORE INSERT ON identity_audit
      FOR EACH ROW WHEN (NEW.action = 'ministry_access_changed')
      EXECUTE FUNCTION test_fail_access_audit()
    `);
    try {
      const res = await changeAccess({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        accessLevel: 'leader',
        roleIds: [f.guitar],
      });
      expect(res.statusCode).toBe(500);
    } finally {
      await db.execute(
        sql`DROP TRIGGER test_fail_access_audit ON identity_audit`,
      );
      await db.execute(sql`DROP FUNCTION test_fail_access_audit()`);
    }
    expect(await levelOf(ws('val'))).toBe('volunteer');
    expect(await heldRoles(ws('val'))).toEqual([f.vocals, f.keys].sort());
    expect(await audits()).toEqual([]);
  });

  describe('telling the person their level changed', () => {
    const levelChanged = (data: Record<string, unknown>, userId: string) =>
      expect.objectContaining({
        kind: 'ministry_leader_level_changed',
        to: [{ userId, churchId: CHURCH_A }],
        data,
      });
    const levelChangedCalls = () =>
      notifications.enqueue.mock.calls.filter(
        ([input]) => input.kind === 'ministry_leader_level_changed',
      );

    it('enqueues identifiers and the new level when a volunteer is made leader', async () => {
      const res = await changeAccess({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        accessLevel: 'leader',
      });

      expect(res.statusCode).toBe(200);
      expect(levelChangedCalls()).toHaveLength(1);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        levelChanged(
          {
            membershipId: ws('val'),
            ministryId: f.worship,
            ministryAccessLevel: 'leader',
          },
          'val',
        ),
      );
    });

    it('enqueues once, not again for the Roles, when a leader is made volunteer with new Roles', async () => {
      const res = await changeAccess({
        as: 'ada',
        member: 'lea',
        membership: ws('lea'),
        accessLevel: 'volunteer',
        roleIds: [f.guitar],
      });

      expect(res.statusCode).toBe(200);
      expect(notifications.enqueue).toHaveBeenCalledTimes(1);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        levelChanged(
          {
            membershipId: ws('lea'),
            ministryId: f.worship,
            ministryAccessLevel: 'volunteer',
          },
          'lea',
        ),
      );
    });

    it('sends nothing when the level stays the same, with or without a Roles change', async () => {
      for (const [member, accessLevel, roleIds] of [
        ['lea', 'leader', undefined],
        ['pia', 'leader', [f.vocals, f.guitar]],
        ['val', 'volunteer', [f.vocals]],
      ] as const) {
        const res = await changeAccess({
          as: 'ada',
          member,
          membership: ws(member),
          accessLevel,
          roleIds,
        });
        expect(res.statusCode, member).toBe(200);
      }
      expect(notifications.enqueue).not.toHaveBeenCalled();
    });

    it('sends nothing on a Roles-only edit', async () => {
      const res = await editRoles({
        as: 'lea',
        member: 'kim',
        membership: ws('kim'),
        roleIds: [f.guitar, f.vocals],
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().changed).toBe(true);
      expect(notifications.enqueue).not.toHaveBeenCalled();
    });

    it('sends nothing when an admin changes their own level', async () => {
      await serves({
        key: 'ada',
        ministryId: f.kids,
        level: 'volunteer',
        roleIds: [f.teacher],
      });
      const own = memberships.get(`ada:${f.kids}`) ?? '';

      const res = await changeAccess({
        as: 'ada',
        member: 'ada',
        membership: own,
        accessLevel: 'leader',
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().changed).toBe(true);
      expect(levelChangedCalls()).toHaveLength(0);
    });

    it('sends nothing when the change is refused', async () => {
      const res = await changeAccess({
        as: 'ada',
        member: 'lea',
        membership: ws('lea'),
        accessLevel: 'volunteer',
      });

      expect(res.statusCode).toBe(409);
      expect(notifications.enqueue).not.toHaveBeenCalled();
    });
  });

  it('applies authority at once: a promoted volunteer can manage others, a demoted leader cannot', async () => {
    const edit = (as: string) =>
      editRoles({
        as,
        member: 'kim',
        membership: ws('kim'),
        roleIds: [f.guitar, f.vocals],
      });
    expect((await edit('val')).statusCode).toBe(403);
    await changeAccess({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      accessLevel: 'leader',
    });
    expect((await edit('val')).statusCode).toBe(200);
    await changeAccess({
      as: 'ada',
      member: 'pia',
      membership: ws('pia'),
      accessLevel: 'volunteer',
    });
    expect((await edit('pia')).statusCode).toBe(403);
  });
});

interface RemoveInput {
  as?: string;
  member: string;
  membership: string;
  locale?: string;
  /** The request body; absent sends none, as older clients do. */
  body?: unknown;
}

function removeFrom({ as, member, membership, locale, body }: RemoveInput) {
  return app.inject({
    method: 'DELETE',
    url: `/api/v1/people/${memberId(member)}/ministry-memberships/${membership}`,
    headers: as ? { [USER_HEADER]: as } : {},
    cookies: locale ? { [testLocale.localeCookieName]: locale } : {},
    ...(body === undefined ? {} : { payload: body as never }),
  });
}

async function membershipRow(id: string) {
  const [row] = await db
    .select({
      status: ministryMembership.status,
      leftAt: ministryMembership.leftAt,
      ministryAccessLevel: storedMinistryLevel,
    })
    .from(ministryMembership)
    .where(eq(ministryMembership.id, id));
  return row;
}

describe('DELETE /people/:memberId/ministry-memberships/:membershipId', () => {
  const ws = (key: string) => memberships.get(`${key}:${f.worship}`) ?? '';

  it('ends only the target membership at one Instant, keeping its Roles and recording one audit', async () => {
    const res = await removeFrom({
      as: 'ada',
      member: 'kim',
      membership: ws('kim'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      memberId: memberId('kim'),
      membershipId: ws('kim'),
      status: 'inactive',
      leftAt: NOW,
      changed: true,
    });
    expect(await membershipRow(ws('kim'))).toEqual({
      status: 'inactive',
      leftAt: new Date(NOW),
      ministryAccessLevel: 'volunteer',
    });
    expect(await heldRoles(ws('kim'))).toEqual([f.guitar]);
    // The unrelated Kids leadership and the Church Membership stay.
    expect(
      await membershipRow(memberships.get(`kim:${f.kids}`) ?? ''),
    ).toMatchObject({ status: 'active', leftAt: null });
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      churchId: CHURCH_A,
      actorId: 'ada',
      subjectId: 'kim',
      action: 'ministry_membership_ended',
      details: {
        churchMembershipId: memberId('kim'),
        ministryMembershipId: ws('kim'),
        ministryId: f.worship,
        retainedRoleIds: [f.guitar],
        withdrawnAvailabilityCheckIds: [],
        beforeStatus: 'active',
        afterStatus: 'inactive',
      },
      timestamp: new Date(NOW),
    });
    expect(rows[0]?.correlationId.length).toBeGreaterThan(0);
  });

  describe('telling the removed person', () => {
    const removed = (data: Record<string, unknown>, userId = 'kim') =>
      expect.objectContaining({
        kind: 'ministry_removed',
        to: [{ userId, churchId: CHURCH_A }],
        data,
      });
    const removedCalls = () =>
      notifications.enqueue.mock.calls.filter(
        ([input]) => input.kind === 'ministry_removed',
      );

    it('enqueues "removed" with identifiers only when no message is written', async () => {
      const res = await removeFrom({
        as: 'ada',
        member: 'kim',
        membership: ws('kim'),
      });

      expect(res.statusCode).toBe(200);
      expect(removedCalls()).toHaveLength(1);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        removed({
          membershipId: ws('kim'),
          ministryId: f.worship,
          actorId: 'ada',
        }),
      );
      expect(removedCalls()[0]?.[0].data).not.toHaveProperty('message');
    });

    it('carries the remover’s message, trimmed', async () => {
      const res = await removeFrom({
        as: 'lea',
        member: 'val',
        membership: ws('val'),
        body: { message: '  Obrigado por tudo, Val.  ' },
      });

      expect(res.statusCode).toBe(200);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        removed(
          {
            membershipId: ws('val'),
            ministryId: f.worship,
            actorId: 'lea',
            message: 'Obrigado por tudo, Val.',
          },
          'val',
        ),
      );
    });

    it('treats an empty or blank message as none', async () => {
      for (const [key, message] of [
        ['kim', ''],
        ['val', ' \n\t '],
      ] as const) {
        const res = await removeFrom({
          as: 'ada',
          member: key,
          membership: ws(key),
          body: { message },
        });
        expect(res.statusCode, key).toBe(200);
      }
      const calls = removedCalls();
      expect(calls).toHaveLength(2);
      for (const [input] of calls) {
        expect(input.data).not.toHaveProperty('message');
      }
    });

    it('bounds the message at 500 characters, refusing a longer one and removing nothing', async () => {
      const longest = 'a'.repeat(500);
      const tooLong = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        body: { message: `${longest}a` },
      });
      expect(tooLong.statusCode).toBe(422);
      expect(tooLong.json().error).toBe('VALIDATION_ERROR');
      expect(await membershipRow(ws('val'))).toMatchObject({
        status: 'active',
      });
      expect(removedCalls()).toHaveLength(0);

      const atLimit = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        body: { message: ` ${longest} ` },
      });
      expect(atLimit.statusCode).toBe(200);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        removed(
          {
            membershipId: ws('val'),
            ministryId: f.worship,
            actorId: 'ada',
            message: longest,
          },
          'val',
        ),
      );
    });

    it('sends nothing when an admin removes themselves', async () => {
      await serves({
        key: 'ada',
        ministryId: f.kids,
        level: 'volunteer',
        roleIds: [f.teacher],
      });
      const own = memberships.get(`ada:${f.kids}`) ?? '';

      const res = await removeFrom({
        as: 'ada',
        member: 'ada',
        membership: own,
        body: { message: 'Saindo' },
      });

      expect(res.statusCode).toBe(200);
      expect(removedCalls()).toHaveLength(0);
    });

    it('sends nothing when the removal is refused', async () => {
      const res = await removeFrom({
        as: 'lea',
        member: 'pia',
        membership: ws('pia'),
        body: { message: 'Tchau' },
      });

      expect(res.statusCode).toBe(403);
      expect(removedCalls()).toHaveLength(0);
    });
  });

  describe('authority and scope', () => {
    it('lets a leader remove a volunteer-level member of their Ministry, but never themselves or a peer leader', async () => {
      const own = await removeFrom({
        as: 'lea',
        member: 'lea',
        membership: ws('lea'),
      });
      const peer = await removeFrom({
        as: 'lea',
        member: 'pia',
        membership: ws('pia'),
      });
      expect([own.statusCode, peer.statusCode]).toEqual([403, 403]);
      expect(own.json().error).toBe('FORBIDDEN');

      const volunteer = await removeFrom({
        as: 'lea',
        member: 'val',
        membership: ws('val'),
      });
      expect(volunteer.statusCode).toBe(200);
      expect(await membershipRow(ws('pia'))).toMatchObject({
        status: 'active',
      });
      expect(await membershipRow(ws('lea'))).toMatchObject({
        status: 'active',
      });
      expect(await audits()).toHaveLength(1);
    });

    it('lets an admin remove a leader', async () => {
      const res = await removeFrom({
        as: 'ada',
        member: 'pia',
        membership: ws('pia'),
      });
      expect(res.statusCode).toBe(200);
      expect(await membershipRow(ws('pia'))).toMatchObject({
        status: 'inactive',
        ministryAccessLevel: 'volunteer',
      });
    });

    it('hides a Ministry the caller does not lead, and refuses callers without People capability', async () => {
      // kim leads Kids only; their own Worship membership is volunteer-level.
      const outside = await removeFrom({
        as: 'kim',
        member: 'val',
        membership: ws('val'),
      });
      expect(outside.statusCode).toBe(404);
      const noPeople = await removeFrom({
        as: 'ord',
        member: 'val',
        membership: ws('val'),
      });
      expect(noPeople.statusCode).toBe(403);
      const anonymous = await removeFrom({
        member: 'val',
        membership: ws('val'),
      });
      expect(anonymous.statusCode).toBe(401);
      for (const membership of [
        '00000000-0000-4000-8000-000000000000',
        ws('pia'),
      ]) {
        const res = await removeFrom({ as: 'ada', member: 'val', membership });
        expect(res.statusCode, membership).toBe(404);
      }
      // A malformed id fails validation (#1221).
      const malformed = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: 'not-a-uuid',
      });
      expect(malformed.statusCode).toBe(422);
      expect(malformed.json().error).toBe('VALIDATION_ERROR');
      expect(await membershipRow(ws('val'))).toMatchObject({
        status: 'active',
      });
      expect(await audits()).toEqual([]);
    });

    it('refuses repeating an ended removal as inactive to an admin and hides it from its leader, keeping the first leftAt and audit', async () => {
      const first = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
      });
      expect(first.statusCode).toBe(200);
      setTestClock({
        instant: parseInstant({ value: '2026-11-04T12:00:00.000Z' }),
      });

      const asLeader = await removeFrom({
        as: 'lea',
        member: 'val',
        membership: ws('val'),
      });
      expect(asLeader.statusCode).toBe(404);
      const again = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
        locale: 'pt-BR',
      });
      expect(again.statusCode).toBe(409);
      expect(again.json()).toEqual({
        error: 'MINISTRY_MEMBERSHIP_INACTIVE',
        message: m.error_ministry_membership_inactive({}, { locale: 'pt-BR' }),
      });
      expect(await membershipRow(ws('val'))).toMatchObject({
        leftAt: new Date(NOW),
      });
      expect(await audits()).toHaveLength(1);
    });
  });

  it('may end the last Ministry, keeping Church Membership and the active Volunteer profile', async () => {
    const res = await removeFrom({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
    });
    expect(res.statusCode).toBe(200);
    const [profile] = await db
      .select({ leftAt: volunteerTable.leftAt })
      .from(volunteerTable)
      .where(eq(volunteerTable.userId, 'val'));
    expect(profile).toEqual({ leftAt: null });
    const [churchMembership] = await db
      .select({ role: storedChurchRole })
      .from(member)
      .where(eq(member.id, memberId('val')));
    expect(churchMembership).toEqual({ role: 'member' });
    // The detail now has no Ministry cards for the admin.
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/people/${memberId('val')}`,
      headers: { [USER_HEADER]: 'ada' },
    });
    expect(detail.json().ministries).toEqual([]);
  });

  describe('the upcoming-Assignment guard', () => {
    it('refuses with every upcoming Assignment on any Role and changes nothing', async () => {
      const vocals = await service({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
        status: 'draft',
      });
      // A running multi-day Event protects its already-ended Shift.
      const keys = await service({
        roleId: f.keys,
        title: 'Retiro',
        eventStart: '2026-11-02T10:00:00.000Z',
        eventEnd: '2026-11-04T10:00:00.000Z',
        shiftStart: '2026-11-02T10:00:00.000Z',
        shiftEnd: '2026-11-02T12:00:00.000Z',
        status: 'pending',
      });

      const res = await removeFrom({
        as: 'lea',
        member: 'val',
        membership: ws('val'),
        locale: 'en',
      });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({
        error: 'UPCOMING_ASSIGNMENTS',
        message: m.error_upcoming_assignments({}, { locale: 'en' }),
        assignments: [
          { ...keys, roleName: 'Keys' },
          { ...vocals, roleName: 'Vocals' },
        ],
      });
      expect(await membershipRow(ws('val'))).toMatchObject({
        status: 'active',
        leftAt: null,
      });
      expect(await audits()).toEqual([]);
    });

    it('ignores past and cancelled Assignments, which stay as history', async () => {
      const past = await service({
        roleId: f.vocals,
        title: 'Ontem',
        eventStart: '2026-11-02T10:00:00.000Z',
        eventEnd: '2026-11-03T12:00:00.000Z',
        status: 'pending',
      });
      await service({
        roleId: f.vocals,
        title: 'Cancelado',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
        eventStatus: 'cancelled',
      });
      await service({
        roleId: f.keys,
        title: 'Cancelado depois',
        eventStart: '2026-11-16T10:00:00.000Z',
        eventEnd: '2026-11-16T12:00:00.000Z',
        status: 'cancelled',
      });

      const res = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
      });
      expect(res.statusCode).toBe(200);
      const [kept] = await db
        .select({ status: assignment.status })
        .from(assignment)
        .where(eq(assignment.id, past.assignmentId));
      expect(kept).toEqual({ status: 'pending' });
    });
  });

  it('rolls the removal and the withdrawal back when its audit cannot be written', async () => {
    const { pending } = await answeredChecks();
    await db.execute(sql`
      CREATE OR REPLACE FUNCTION test_fail_end_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$
    `);
    await db.execute(sql`
      CREATE TRIGGER test_fail_end_audit BEFORE INSERT ON identity_audit
      FOR EACH ROW WHEN (NEW.action = 'ministry_membership_ended')
      EXECUTE FUNCTION test_fail_end_audit()
    `);
    try {
      const res = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
      });
      expect(res.statusCode).toBe(500);
      expect(res.json().error).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      await db.execute(sql`DROP TRIGGER test_fail_end_audit ON identity_audit`);
      await db.execute(sql`DROP FUNCTION test_fail_end_audit()`);
    }
    expect(await membershipRow(ws('val'))).toMatchObject({
      status: 'active',
      leftAt: null,
    });
    expect(await checkRow(pending)).toMatchObject({ withdrawnAt: null });
    expect(await audits()).toEqual([]);
  });

  describe('availability checks', () => {
    it('withdraws pending and confirmed checks in non-past Cycles, keeping every answer and past history', async () => {
      const { pending, confirmed, past, unavailableShiftId } =
        await answeredChecks();

      const res = await removeFrom({
        as: 'ada',
        member: 'val',
        membership: ws('val'),
      });

      expect(res.statusCode).toBe(200);
      expect(await checkRow(pending)).toMatchObject({
        state: 'pending',
        withdrawnAt: new Date(NOW),
      });
      expect(await checkRow(confirmed)).toMatchObject({
        state: 'confirmed',
        confirmedAt: new Date('2026-11-01T09:00:00.000Z'),
        withdrawnAt: new Date(NOW),
      });
      expect(await checkRow(past)).toMatchObject({
        state: 'confirmed',
        withdrawnAt: null,
      });
      const answers = await db
        .select({ shiftId: unavailableShift.shiftId })
        .from(unavailableShift)
        .where(eq(unavailableShift.availabilityCheckId, pending));
      expect(answers).toEqual([{ shiftId: unavailableShiftId }]);
      const [audit] = await audits();
      expect(audit?.details).toMatchObject({
        withdrawnAvailabilityCheckIds: [pending, confirmed].sort(),
      });
    });

    it('turns old actionable links into not-found, refusing every answer and confirmation', async () => {
      const { pending, confirmed, culto } = await answeredChecks();
      const asVal = (method: 'GET' | 'PUT' | 'POST', path: string) =>
        app.inject({
          method,
          url: `/api/v1/volunteer/availability-checks${path}`,
          headers: { [USER_HEADER]: 'val' },
          ...(method === 'PUT'
            ? { payload: { shiftIds: [culto.shift.id] } }
            : {}),
        });
      const before = await asVal('GET', '');
      expect(
        before.json().checks.map((check: { id: string }) => check.id),
      ).toEqual(expect.arrayContaining([pending, confirmed]));

      await removeFrom({ as: 'ada', member: 'val', membership: ws('val') });

      expect((await asVal('GET', '')).json()).toEqual({
        checks: [],
        counts: { total: 0, pending: 0, confirmed: 0 },
      });
      for (const id of [pending, confirmed]) {
        for (const [method, path] of [
          ['GET', `/${id}`],
          ['PUT', `/${id}/answer`],
        ] as const) {
          const res = await asVal(method, path);
          expect(res.statusCode, `${method} ${path}`).toBe(404);
          expect(res.json().error).toBe('NOT_FOUND');
        }
      }
      expect(await checkRow(pending)).toMatchObject({
        state: 'pending',
        confirmedAt: null,
      });
      const answers = await db
        .select({ shiftId: unavailableShift.shiftId })
        .from(unavailableShift)
        .where(eq(unavailableShift.availabilityCheckId, confirmed));
      expect(answers).toEqual([]);
    });

    it('leaves an ended member out of reminders, new asks and availability status', async () => {
      const { culto } = await answeredChecks();
      // kim still answers for Worship, so the reminder has someone to reach.
      await buildAvailabilityCheck({
        db,
        churchId: CHURCH_A,
        cycleId: culto.event.cycleId,
        ministryMembershipId: ws('kim'),
      });
      await removeFrom({ as: 'ada', member: 'val', membership: ws('val') });

      await db.insert(availabilityAsk).values({
        churchId: CHURCH_A,
        ministryId: f.worship,
        cycleId: culto.event.cycleId,
        askedAt: new Date(NOW),
      });
      await db
        .update(ministryParticipation)
        .set({ state: 'availability_requested' })
        .where(eq(ministryParticipation.id, culto.participation.id));

      const reminded = await app.inject({
        method: 'POST',
        url: `/api/v1/prepare/cycles/${culto.event.cycleId}/remind-availability`,
        headers: { [USER_HEADER]: 'lea' },
        payload: { ministryId: f.worship },
      });
      expect(reminded.statusCode).toBe(200);
      expect(notifications.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'availability_reminder',
          to: [{ userId: 'kim', churchId: CHURCH_A }],
        }),
      );

      const status = await app.inject({
        method: 'GET',
        url: `/api/v1/prepare/cycles/${culto.event.cycleId}/availability-status?ministryId=${f.worship}`,
        headers: { [USER_HEADER]: 'lea' },
      });
      expect(status.statusCode).toBe(200);
      expect(JSON.stringify(status.json())).not.toContain(
        volunteers.get(`val:${CHURCH_A}`),
      );

      const { cycle } = await preparing();
      const asked = await askAvailability(cycle);
      expect(asked.statusCode).toBe(200);
      expect(await checksOf(ws('val'))).toHaveLength(3);
    });
  });

  describe('when writes overlap', () => {
    const lockValWorship = () =>
      `SELECT id FROM ministry_membership WHERE id = '${ws('val')}' FOR NO KEY UPDATE`;
    const removeVal = () =>
      removeFrom({ as: 'ada', member: 'val', membership: ws('val') });

    interface AssignInput {
      shiftId: string;
      shiftRequirementId: string;
    }

    const assignVal = ({ shiftId, shiftRequirementId }: AssignInput) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/assign/shifts/${shiftId}/assignments`,
        headers: { [USER_HEADER]: 'lea' },
        payload: {
          volunteerId: volunteers.get(`val:${CHURCH_A}`),
          shiftRequirementId,
        },
      });

    const culto = () =>
      openShift({
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });

    it('refuses the removal when an Assignment commits first', async () => {
      const { shift, requirement } = await culto();
      const [created, removed] = (await holding({
        lock: lockValWorship(),
        steps: [
          () =>
            assignVal({
              shiftId: shift.id,
              shiftRequirementId: requirement.id,
            }),
          removeVal,
        ],
      })) as Awaited<ReturnType<typeof removeFrom>>[];

      expect(created?.statusCode).toBe(201);
      expect(removed?.statusCode).toBe(409);
      expect(removed?.json().assignments).toEqual([
        expect.objectContaining({
          assignmentId: created?.json().assignment.id,
        }),
      ]);
      expect(await membershipRow(ws('val'))).toMatchObject({
        status: 'active',
      });
    });

    it('refuses the Assignment after the removal commits first', async () => {
      const { shift, requirement } = await culto();
      const [removed, created] = (await holding({
        lock: lockValWorship(),
        steps: [
          removeVal,
          () =>
            assignVal({
              shiftId: shift.id,
              shiftRequirementId: requirement.id,
            }),
        ],
      })) as Awaited<ReturnType<typeof removeFrom>>[];

      expect(removed?.statusCode).toBe(200);
      // Not being in the Ministry is the hard refusal, unlike a missing Role.
      expect(created?.statusCode).toBe(409);
      expect(created?.json().error).toBe('HARD_CONSTRAINT_VIOLATION');
      expect(
        await db
          .select()
          .from(assignment)
          .where(eq(assignment.shiftId, shift.id)),
      ).toEqual([]);
    });

    it('refuses the removal when a reassignment to the Volunteer commits first, and the reassignment after it', async () => {
      const kimsTurn = await service({
        key: 'kim',
        roleId: f.vocals,
        title: 'Culto',
        eventStart: '2026-11-15T10:00:00.000Z',
        eventEnd: '2026-11-15T12:00:00.000Z',
      });
      const reassign = () =>
        app.inject({
          method: 'PATCH',
          url: `/api/v1/assign/assignments/${kimsTurn.assignmentId}/reassign`,
          headers: { [USER_HEADER]: 'lea' },
          payload: { volunteerId: volunteers.get(`val:${CHURCH_A}`) },
        });

      const [removed, reassigned] = (await holding({
        lock: lockValWorship(),
        steps: [removeVal, reassign],
      })) as Awaited<ReturnType<typeof removeFrom>>[];
      expect(removed?.statusCode).toBe(200);
      expect(reassigned?.statusCode).toBe(409);
      expect(reassigned?.json().error).toBe('HARD_CONSTRAINT_VIOLATION');
      const [kept] = await db
        .select({ volunteerId: assignment.volunteerId })
        .from(assignment)
        .where(eq(assignment.id, kimsTurn.assignmentId));
      expect(kept?.volunteerId).toBe(volunteers.get(`kim:${CHURCH_A}`));
    });

    it('withdraws a check whose confirmation committed first, and refuses one that waited on the removal', async () => {
      const { pending, confirmed } = await answeredChecks();
      const confirm = (id: string) => () =>
        app.inject({
          method: 'PUT',
          url: `/api/v1/volunteer/availability-checks/${id}/answer`,
          payload: { shiftIds: [] },
          headers: { [USER_HEADER]: 'val' },
        });

      const [answered, removed] = (await holding({
        lock: lockValWorship(),
        steps: [confirm(pending), removeVal],
      })) as Awaited<ReturnType<typeof removeFrom>>[];
      expect(answered?.statusCode).toBe(200);
      expect(removed?.statusCode).toBe(200);
      expect(await checkRow(pending)).toMatchObject({
        state: 'confirmed',
        withdrawnAt: new Date(NOW),
      });

      // kim's Worship check: the removal holds the lock first this time.
      const kimCheck = (
        await buildAvailabilityCheck({
          db,
          churchId: CHURCH_A,
          cycleId: (await checkRow(confirmed))?.cycleId ?? '',
          ministryMembershipId: ws('kim'),
        })
      ).id;
      const [removedKim, late] = (await holding({
        lock: `SELECT id FROM ministry_membership WHERE id = '${ws('kim')}' FOR NO KEY UPDATE`,
        steps: [
          () => removeFrom({ as: 'ada', member: 'kim', membership: ws('kim') }),
          () =>
            app.inject({
              method: 'PUT',
              url: `/api/v1/volunteer/availability-checks/${kimCheck}/answer`,
              payload: { shiftIds: [] },
              headers: { [USER_HEADER]: 'kim' },
            }),
        ],
      })) as Awaited<ReturnType<typeof removeFrom>>[];
      expect(removedKim?.statusCode).toBe(200);
      expect(late?.statusCode).toBe(404);
      expect(await checkRow(kimCheck)).toMatchObject({
        state: 'pending',
        withdrawnAt: new Date(NOW),
      });
    });

    it('never leaves a check created around the removal actionable, in either order', async () => {
      const first = await preparing();
      const [asked, removed] = (await holding({
        lock: lockValWorship(),
        steps: [() => askAvailability(first.cycle), removeVal],
      })) as Awaited<ReturnType<typeof removeFrom>>[];
      expect([asked?.statusCode, removed?.statusCode]).toEqual([200, 200]);
      const [created] = await checksOf(ws('val'));
      expect(created?.withdrawnAt).toEqual(new Date(NOW));

      const kimWorship = ws('kim');
      const second = await preparing({ name: 'Janeiro', month: '2027-01' });
      const [removedKim, askedAfter] = (await holding({
        lock: `SELECT id FROM ministry_membership WHERE id = '${kimWorship}' FOR NO KEY UPDATE`,
        steps: [
          () =>
            removeFrom({ as: 'ada', member: 'kim', membership: kimWorship }),
          () => askAvailability(second.cycle),
        ],
      })) as Awaited<ReturnType<typeof removeFrom>>[];
      expect([removedKim?.statusCode, askedAfter?.statusCode]).toEqual([
        200, 200,
      ]);
      // kim's earlier check from the first ask is withdrawn; the later ask created none.
      const kimChecks = await checksOf(kimWorship);
      expect(
        kimChecks.filter((check) => check.cycleId === second.cycle.id),
      ).toEqual([]);
      expect(kimChecks.every((check) => check.withdrawnAt !== null)).toBe(true);
    });
  });
});

describe('Roles changed while a Schedule asks for availability', () => {
  const ws = (key: string) => memberships.get(`${key}:${f.worship}`) ?? '';

  interface AnswersRow {
    volunteerId: string;
    state: string;
    unavailableShiftCount: number;
    shiftCount: number;
  }

  /** A Worship Schedule asked in March: Manhã needs Vocals, Noite needs Guitar. */
  async function asking() {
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
    const asked = await askAvailability(cycle);
    expect(asked.statusCode).toBe(200);
    notifications.enqueue.mockClear();
    return { cycle, participation, manha, noite };
  }

  async function answers(cycle: { id: string }) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/prepare/cycles/${cycle.id}/availability-status?ministryId=${f.worship}`,
      headers: { [USER_HEADER]: 'lea' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { asked: number; statuses: AnswersRow[] };
    const rowOf = (key: string) =>
      body.statuses.find(
        (row) => row.volunteerId === volunteers.get(`${key}:${CHURCH_A}`),
      );
    return { ...body, rowOf };
  }

  const liveCheckOf = async (key: string) =>
    (await checksOf(ws(key))).filter((check) => check.withdrawnAt === null);

  const enqueued = () =>
    notifications.enqueue.mock.calls.map(([call]) => ({
      kind: call.kind,
      to: call.to,
      data: call.data,
    }));

  const opened = (key: string, cycleId: string, checkId: string) => ({
    kind: 'availability_opened',
    to: [{ userId: key, churchId: CHURCH_A }],
    data: { cycleId, ministryId: f.worship, checkId },
  });

  const auditDetails = async () =>
    (await audits()).map(
      (row) => row.details as unknown as Record<string, unknown>,
    );

  it('opens a check for a Role gained during an ask, pending for the leader, telling only that person', async () => {
    const { cycle } = await asking();
    expect((await answers(cycle)).asked).toBe(3);

    const res = await editRoles({
      as: 'ada',
      member: 'lea',
      membership: ws('lea'),
      roleIds: [f.vocals],
    });

    expect(res.statusCode).toBe(200);
    const [check] = await liveCheckOf('lea');
    expect(check).toMatchObject({ cycleId: cycle.id, state: 'pending' });
    const after = await answers(cycle);
    expect(after.asked).toBe(4);
    expect(after.rowOf('lea')).toMatchObject({
      state: 'pending',
      unavailableShiftCount: 0,
      shiftCount: 1,
    });
    expect(enqueued()).toEqual([opened('lea', cycle.id, check?.id ?? '')]);
    expect(await auditDetails()).toMatchObject([
      { withdrawnAvailabilityCheckIds: [], reopenedAvailabilityCheckIds: [] },
    ]);
  });

  it('grows a check already held to the Shifts of a newly gained Role, telling nobody', async () => {
    const { cycle } = await asking();
    const [before] = await liveCheckOf('val');

    const res = await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.vocals, f.keys, f.guitar],
    });

    expect(res.statusCode).toBe(200);
    expect((await checksOf(ws('val'))).map((check) => check.id)).toEqual([
      before?.id,
    ]);
    expect((await answers(cycle)).rowOf('val')).toMatchObject({
      state: 'pending',
      shiftCount: 2,
    });
    expect(enqueued()).toEqual([]);
  });

  it('withdraws the check when every needed Role is lost, dropping it from the answers and counts, and audits its id', async () => {
    const { cycle, manha } = await asking();
    const [check] = await liveCheckOf('val');
    await buildUnavailableShift({
      db,
      churchId: CHURCH_A,
      availabilityCheckId: check?.id ?? '',
      shiftId: manha.id,
    });

    const res = await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.keys, f.bass],
    });

    expect(res.statusCode).toBe(200);
    expect(await checkRow(check?.id ?? '')).toMatchObject({
      state: 'pending',
      withdrawnAt: new Date(NOW),
    });
    const after = await answers(cycle);
    expect(after.asked).toBe(2);
    expect(after.rowOf('val')).toBeUndefined();
    const kept = await db
      .select({ shiftId: unavailableShift.shiftId })
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, check?.id ?? ''));
    expect(kept).toEqual([{ shiftId: manha.id }]);
    expect(await auditDetails()).toMatchObject([
      {
        withdrawnAvailabilityCheckIds: [check?.id],
        reopenedAvailabilityCheckIds: [],
      },
    ]);
    expect(enqueued()).toEqual([]);
  });

  it('keeps the check on a Role still needed, counting only its Shifts', async () => {
    const { cycle, manha, noite } = await asking();
    await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.vocals, f.keys, f.guitar],
    });
    const [check] = await liveCheckOf('val');
    for (const shift of [manha, noite]) {
      await buildUnavailableShift({
        db,
        churchId: CHURCH_A,
        availabilityCheckId: check?.id ?? '',
        shiftId: shift.id,
      });
    }

    const res = await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.keys, f.guitar],
    });

    expect(res.statusCode).toBe(200);
    expect(await liveCheckOf('val')).toMatchObject([{ id: check?.id }]);
    expect((await answers(cycle)).rowOf('val')).toMatchObject({
      state: 'pending',
      unavailableShiftCount: 1,
      shiftCount: 1,
    });
    expect((await auditDetails())[1]).toMatchObject({
      withdrawnAvailabilityCheckIds: [],
      reopenedAvailabilityCheckIds: [],
    });
    expect(enqueued()).toEqual([]);
  });

  it('reopens the same check as pending with its earlier answers when the Role comes back', async () => {
    const { cycle, manha } = await asking();
    const [check] = await liveCheckOf('val');
    const checkId = check?.id ?? '';
    await buildUnavailableShift({
      db,
      churchId: CHURCH_A,
      availabilityCheckId: checkId,
      shiftId: manha.id,
    });
    await db
      .update(availabilityCheck)
      .set({
        state: 'confirmed',
        confirmedAt: new Date('2026-11-02T09:00:00.000Z'),
      })
      .where(eq(availabilityCheck.id, checkId));
    await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.keys, f.bass],
    });
    expect(await liveCheckOf('val')).toEqual([]);
    // A later edit, so the two audits sort by when they were written.
    setTestClock({
      instant: parseInstant({ value: '2026-11-03T12:01:00.000Z' }),
    });

    const res = await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.keys, f.vocals],
    });

    expect(res.statusCode).toBe(200);
    expect(await checksOf(ws('val'))).toMatchObject([
      { id: checkId, state: 'pending', confirmedAt: null, withdrawnAt: null },
    ]);
    expect((await answers(cycle)).rowOf('val')).toMatchObject({
      state: 'pending',
      unavailableShiftCount: 1,
      shiftCount: 1,
    });
    expect(enqueued()).toEqual([opened('val', cycle.id, checkId)]);
    expect((await auditDetails())[1]).toMatchObject({
      withdrawnAvailabilityCheckIds: [],
      reopenedAvailabilityCheckIds: [checkId],
    });
  });

  it('opens nothing for a Role gained after publishing, and still withdraws on a Role lost', async () => {
    const { participation } = await asking();
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, participation.id));
    const [valCheck] = await liveCheckOf('val');

    const gained = await editRoles({
      as: 'ada',
      member: 'lea',
      membership: ws('lea'),
      roleIds: [f.vocals],
    });
    const lost = await editRoles({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      roleIds: [f.keys, f.bass],
    });

    expect([gained.statusCode, lost.statusCode]).toEqual([200, 200]);
    expect(await checksOf(ws('lea'))).toEqual([]);
    expect(await checkRow(valCheck?.id ?? '')).toMatchObject({
      withdrawnAt: new Date(NOW),
    });
    // Both edits share the clock's instant: find val's audit by its subject.
    const valAudits = (await audits()).filter((row) => row.subjectId === 'val');
    expect(valAudits.map((row) => row.details)).toMatchObject([
      { withdrawnAvailabilityCheckIds: [valCheck?.id] },
    ]);
    expect(enqueued()).toEqual([]);
  });

  it('opens and withdraws through a level change that carries Roles, and a level-only change touches no check', async () => {
    const { cycle } = await asking();
    const [kimCheck] = await liveCheckOf('kim');

    const demoted = await changeAccess({
      as: 'ada',
      member: 'lea',
      membership: ws('lea'),
      accessLevel: 'volunteer',
      roleIds: [f.guitar],
    });
    expect(demoted.statusCode).toBe(200);
    const [leaCheck] = await liveCheckOf('lea');
    expect(leaCheck).toMatchObject({ cycleId: cycle.id, state: 'pending' });
    expect(enqueued()).toEqual([
      opened('lea', cycle.id, leaCheck?.id ?? ''),
      expect.objectContaining({ kind: 'ministry_leader_level_changed' }),
    ]);

    notifications.enqueue.mockClear();
    const promoted = await changeAccess({
      as: 'ada',
      member: 'kim',
      membership: ws('kim'),
      accessLevel: 'leader',
      roleIds: [],
    });
    expect(promoted.statusCode).toBe(200);
    expect(await checkRow(kimCheck?.id ?? '')).toMatchObject({
      withdrawnAt: new Date(NOW),
    });
    // Both edits share the clock's instant: find each audit by its subject.
    const rows = await audits();
    const detailsOf = (subjectId: string) =>
      rows
        .filter((row) => row.subjectId === subjectId)
        .map((row) => row.details);
    expect(rows).toHaveLength(2);
    expect(detailsOf('lea')).toMatchObject([
      { withdrawnAvailabilityCheckIds: [], reopenedAvailabilityCheckIds: [] },
    ]);
    expect(detailsOf('kim')).toMatchObject([
      {
        withdrawnAvailabilityCheckIds: [kimCheck?.id],
        reopenedAvailabilityCheckIds: [],
      },
    ]);

    const levelOnly = await changeAccess({
      as: 'ada',
      member: 'val',
      membership: ws('val'),
      accessLevel: 'leader',
    });
    expect(levelOnly.statusCode).toBe(200);
    expect(await liveCheckOf('val')).toHaveLength(1);
    expect(
      enqueued().filter(({ kind }) => kind === 'availability_opened'),
    ).toEqual([]);
  });

  describe('when a Publish or an Ask overlaps', () => {
    const lockSchedule = (participationId: string) =>
      `SELECT id FROM ministry_participation WHERE id = '${participationId}' FOR NO KEY UPDATE`;
    const gainVocals = () =>
      editRoles({
        as: 'ada',
        member: 'lea',
        membership: ws('lea'),
        roleIds: [f.vocals],
      });
    /** pia serves Manhã, so the Schedule has an Assignment to publish. */
    async function publishable() {
      const schedule = await asking();
      await buildAssignment({
        db,
        churchId: CHURCH_A,
        participationId: schedule.participation.id,
        shiftId: schedule.manha.id,
        volunteerId: volunteers.get(`pia:${CHURCH_A}`) ?? '',
        roleId: f.vocals,
        shiftRequirementId: schedule.manha.requirementId,
        status: 'draft',
      });
      return schedule;
    }
    const publish = (cycle: { id: string }) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/assign/cycles/${cycle.id}/publish?ministryId=${f.worship}`,
        headers: { [USER_HEADER]: 'lea' },
        payload: { confirmBelowFull: true },
      });
    type Reply = Awaited<ReturnType<typeof editRoles>>;

    it('opens no check for a Role gain that waited behind a Publish', async () => {
      const { cycle, participation } = await publishable();

      const [published, gained] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [() => publish(cycle), gainVocals],
      })) as Reply[];

      expect([published?.statusCode, gained?.statusCode]).toEqual([200, 200]);
      expect(await checksOf(ws('lea'))).toEqual([]);
      expect(
        enqueued().filter(({ kind }) => kind === 'availability_opened'),
      ).toEqual([]);
    });

    it('keeps the check of a Role gain that committed before a Publish', async () => {
      const { cycle, participation } = await publishable();

      const [gained, published] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [gainVocals, () => publish(cycle)],
      })) as Reply[];

      expect([gained?.statusCode, published?.statusCode]).toEqual([200, 200]);
      expect(await liveCheckOf('lea')).toMatchObject([
        { cycleId: cycle.id, state: 'pending' },
      ]);
    });

    for (const first of ['assign', 'roles'] as const) {
      it(`finishes a Role change and an Assignment of that Volunteer without deadlock when the ${first} goes first`, async () => {
        const { participation, manha } = await asking();
        // The Assignment share-locks val's membership under its participation lock.
        const assignVal = () =>
          app.inject({
            method: 'POST',
            url: `/api/v1/assign/shifts/${manha.id}/assignments`,
            headers: { [USER_HEADER]: 'lea' },
            payload: {
              volunteerId: volunteers.get(`val:${CHURCH_A}`),
              shiftRequirementId: manha.requirementId,
            },
          });
        const addGuitar = () =>
          editRoles({
            as: 'ada',
            member: 'val',
            membership: ws('val'),
            roleIds: [f.vocals, f.keys, f.guitar],
          });

        const replies = (await holding({
          lock: lockSchedule(participation.id),
          steps:
            first === 'assign'
              ? [assignVal, addGuitar]
              : [addGuitar, assignVal],
        })) as Reply[];

        expect(
          replies.map((reply) => reply.statusCode).sort((a, b) => a - b),
        ).toEqual([200, 201]);
        expect(await heldRoles(ws('val'))).toEqual(
          [f.vocals, f.keys, f.guitar].sort(),
        );
      });
    }

    for (const first of ['ask', 'roles'] as const) {
      it(`finishes a Role change and an Ask without deadlock when the ${first} goes first`, async () => {
        const { cycle, participation } = await preparing();
        const ask = () => askAvailability(cycle);
        // val holds Vocals, so the Ask share-locks the membership the change locks.
        const addGuitar = () =>
          editRoles({
            as: 'ada',
            member: 'val',
            membership: ws('val'),
            roleIds: [f.vocals, f.keys, f.guitar],
          });

        const replies = (await holding({
          lock: lockSchedule(participation.id),
          steps: first === 'ask' ? [ask, addGuitar] : [addGuitar, ask],
        })) as Reply[];

        expect(replies.map((reply) => reply.statusCode)).toEqual([200, 200]);
        expect(await liveCheckOf('val')).toMatchObject([
          { cycleId: cycle.id, state: 'pending' },
        ]);
        expect(await heldRoles(ws('val'))).toEqual(
          [f.vocals, f.keys, f.guitar].sort(),
        );
      });
    }
  });
});

const checkRow = async (id: string) =>
  (
    await db
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, id))
  )[0];

const checksOf = (membershipId: string) =>
  db
    .select()
    .from(availabilityCheck)
    .where(eq(availabilityCheck.ministryMembershipId, membershipId));

/**
 * val's Worship checks: a pending one with a saved answer in November (open),
 * a confirmed one in December (draft) and a confirmed one in a past October.
 */
async function answeredChecks() {
  const culto = await openShift({
    roleId: f.vocals,
    title: 'Culto',
    eventStart: '2026-11-15T10:00:00.000Z',
    eventEnd: '2026-11-15T12:00:00.000Z',
  });
  const cycleOf = async (
    name: string,
    month: string,
    state: SeededCycleLifecycle,
  ) =>
    (
      await buildCycle({
        db,
        churchId: CHURCH_A,
        name,
        startDate: `${month}-01` as never,
        endDate: `${month}-28` as never,
        state,
      })
    ).id;
  const valWs = memberships.get(`val:${f.worship}`) ?? '';
  const pending = (
    await buildAvailabilityCheck({
      db,
      churchId: CHURCH_A,
      cycleId: culto.event.cycleId,
      ministryMembershipId: valWs,
    })
  ).id;
  const unavailableShiftId = culto.shift.id;
  await buildUnavailableShift({
    db,
    churchId: CHURCH_A,
    availabilityCheckId: pending,
    shiftId: unavailableShiftId,
  });
  const confirmed = (
    await buildConfirmedAvailabilityCheck({
      db,
      churchId: CHURCH_A,
      cycleId: await cycleOf('Dezembro', '2026-12', 'draft'),
      ministryMembershipId: valWs,
      id: crypto.randomUUID(),
      confirmedAt: parseInstant({ value: '2026-11-01T09:00:00.000Z' }),
    })
  ).id;
  const past = (
    await buildConfirmedAvailabilityCheck({
      db,
      churchId: CHURCH_A,
      cycleId: await cycleOf('Outubro', '2026-10', 'past-from-open'),
      ministryMembershipId: valWs,
      id: crypto.randomUUID(),
      confirmedAt: parseInstant({ value: '2026-09-20T09:00:00.000Z' }),
    })
  ).id;
  return { culto, pending, confirmed, past, unavailableShiftId };
}

interface PreparingInput {
  name?: string;
  month?: string;
}

/** A Worship Schedule still preparing in its own Open Cycle: one Shift needing Vocals and Guitar. */
async function preparing({
  name = 'Fevereiro',
  month = '2027-02',
}: PreparingInput = {}) {
  const at = (value: string) => parseInstant({ value });
  const cycle = await buildCycle({
    db,
    churchId: CHURCH_A,
    name,
    startDate: `${month}-01` as never,
    endDate: `${month}-28` as never,
    state: 'open',
  });
  const event = await buildEvent({
    db,
    churchId: CHURCH_A,
    cycleId: cycle.id,
    title: `Culto ${name}`,
    start: at(`${month}-10T10:00:00.000Z`),
    end: at(`${month}-10T12:00:00.000Z`),
    status: 'scheduled',
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH_A,
    eventId: event.id,
    start: at(`${month}-10T10:00:00.000Z`),
    end: at(`${month}-10T12:00:00.000Z`),
  });
  const participation = await buildMinistryParticipation({
    db,
    churchId: CHURCH_A,
    ministryId: f.worship,
    eventId: event.id,
    state: 'preparing',
    eventTimeBlockIds: [block.id],
  });
  const shift = await buildShift({
    db,
    churchId: CHURCH_A,
    participationId: participation.id,
    eventTimeBlockId: block.id,
    start: at(`${month}-10T10:00:00.000Z`),
    end: at(`${month}-10T12:00:00.000Z`),
  });
  const sector = await buildSector({
    db,
    churchId: CHURCH_A,
    ministryId: f.worship,
    name: `Stage ${name}`,
  });
  for (const roleId of [f.vocals, f.guitar]) {
    await buildShiftRequirement({
      db,
      churchId: CHURCH_A,
      participationId: participation.id,
      shiftId: shift.id,
      roleId,
      sectorId: sector.id,
      peopleNeeded: 1,
    });
  }
  return { cycle, participation };
}

const askAvailability = (cycle: { id: string }) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/prepare/cycles/${cycle.id}/ask-availability`,
    headers: { [USER_HEADER]: 'lea' },
    payload: { ministryId: f.worship },
  });
