import { appConfig } from '@church/app-config';
import {
  assignment,
  availabilityAsk,
  availabilityCheck,
  identityAudit,
  ministryMembership,
  ministryMembershipRole,
  outboxMessage,
  unavailableShift,
  volunteer,
} from '@church/db';
import {
  addMilliseconds,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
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
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { MinistryMembersController } from '@/modules/core/api/controllers/ministry-members-controller';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryMembersListManager } from '@/modules/core/application/db-ministry-members-list-manager';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryMembersRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-members.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { schedulingNotificationRequestDataSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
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
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const activeChurchResolver = { resolve: vi.fn() };

const db = schedulingTestDb;
const CHURCH = 'a9999999-9999-4999-8999-999999999999';
const NOW = '2026-11-03T12:00:00.000Z';
const USER_HEADER = 'x-test-user';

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
  const outboxRepository = new DrizzleOutboxRepository({ db });
  // Real managers, outbox, undo window, AuthorityService and PostgreSQL; only session and Active Church are seams.
  const notifications = new ChurchNotifications({
    schemas: schedulingNotificationRequestDataSchemas,
    churchIdentity: nullChurchIdentity,
    outboxRepository,
    namedFields: notificationNamedFields,
  });
  const coreNotifications = new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    churchIdentity: nullChurchIdentity,
    outboxRepository,
    namedFields: notificationNamedFields,
  });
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
      notifications: coreNotifications,
      undoWindows: new UndoWindows({ outboxRepository, config: appConfig }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    }),
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: new AuthorityGuard({ manager: authorityManager }),
    config: appConfig,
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

afterEach(() => {
  resetClock();
});

const memberId = (key: string) => `m-${key}-undo`;

interface PersonInput {
  key: string;
  name: string;
  access?: 'admin' | 'member';
}

async function person({ key, name, access = 'member' }: PersonInput) {
  await buildUser({ db, id: key, name, email: `${key}@undo.test` });
  await buildChurchMembership({
    db,
    id: memberId(key),
    churchId: CHURCH,
    userId: key,
    accessLevel: access,
  });
}

const volunteers = new Map<string, string>();

interface ServesInput {
  key: string;
  ministryId: string;
  level: 'leader' | 'volunteer';
  roleIds?: string[];
}

async function serves({ key, ministryId, level, roleIds = [] }: ServesInput) {
  let volunteerId = volunteers.get(key);
  if (!volunteerId) {
    volunteerId = (await buildVolunteer({ db, churchId: CHURCH, userId: key }))
      .id;
    volunteers.set(key, volunteerId);
  }
  await buildMinistryMembership({
    db,
    churchId: CHURCH,
    volunteerId,
    ministryId,
    ministryAccessLevel: level,
    roleIds,
  });
}

interface Fixture {
  worship: string;
  kids: string;
  vocals: string;
  teacher: string;
}

let f: Fixture;

beforeEach(async () => {
  vi.resetAllMocks();
  volunteers.clear();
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
    async ({ userId }: { userId: string }) => ({
      status: 'resolved',
      churchId: CHURCH,
      volunteerId: volunteers.get(userId) ?? null,
      autoSelected: false,
    }),
  );
  await resetSchedulingPhase3Db();
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja',
    slug: 'undo-add',
    timezone: 'UTC',
  });
  const worship = (
    await buildMinistry({ db, churchId: CHURCH, name: 'Worship' })
  ).id;
  const kids = (await buildMinistry({ db, churchId: CHURCH, name: 'Kids' })).id;
  f = {
    worship,
    kids,
    vocals: (
      await buildRole({
        db,
        churchId: CHURCH,
        ministryId: worship,
        name: 'Vocals',
      })
    ).id,
    teacher: (
      await buildRole({
        db,
        churchId: CHURCH,
        ministryId: kids,
        name: 'Teacher',
      })
    ).id,
  };
  await person({ key: 'ada', name: 'Ada Admin', access: 'admin' });
  await person({ key: 'abe', name: 'Abe Admin', access: 'admin' });
  await person({ key: 'lea', name: 'Lea Leader' });
  await serves({ key: 'lea', ministryId: f.worship, level: 'leader' });
  await person({ key: 'kim', name: 'Kim Kids' });
  await serves({ key: 'kim', ministryId: f.kids, level: 'leader' });
  // No Volunteer profile yet.
  await person({ key: 'pat', name: 'Pat Plain' });
  // Serves in Kids: the profile exists before the add.
  await person({ key: 'sid', name: 'Sid Kids' });
  await serves({
    key: 'sid',
    ministryId: f.kids,
    level: 'volunteer',
    roleIds: [f.teacher],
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
  member: key,
  ministryId = f.worship,
  level = 'volunteer',
  roleIds = [f.vocals],
}: AddInput) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/members`,
    headers: { [USER_HEADER]: as },
    payload: { memberId: memberId(key), ministryAccessLevel: level, roleIds },
  });

interface AddedWindow {
  membershipId: string;
  undoWindow: { undoKey: string; endsAt: string };
}

interface UndoInput {
  as: string;
  membershipId: string;
  undoKey: string;
  ministryId?: string;
}

const undo = ({
  as,
  membershipId,
  undoKey,
  ministryId = f.worship,
}: UndoInput) =>
  app.inject({
    method: 'POST',
    url: `/api/v1/ministries/${ministryId}/members/${membershipId}/undo`,
    headers: { [USER_HEADER]: as },
    payload: { undoKey },
  });

async function added(input: AddInput): Promise<AddedWindow> {
  const res = await add(input);
  expect(res.statusCode).toBe(201);
  return res.json();
}

const memberships = (volunteerId: string) =>
  db
    .select({
      id: ministryMembership.id,
      ministryId: ministryMembership.ministryId,
    })
    .from(ministryMembership)
    .where(eq(ministryMembership.volunteerId, volunteerId))
    .orderBy(asc(ministryMembership.id));

const membershipById = async (id: string) =>
  (
    await db
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .where(eq(ministryMembership.id, id))
  )[0];

const rolesOf = (membershipId: string) =>
  db
    .select({ roleId: ministryMembershipRole.roleId })
    .from(ministryMembershipRole)
    .where(eq(ministryMembershipRole.ministryMembershipId, membershipId));

const profiles = (userId: string) =>
  db
    .select({ id: volunteer.id })
    .from(volunteer)
    .where(eq(volunteer.userId, userId));

const outbox = () => db.select().from(outboxMessage);

const audits = () =>
  db
    .select()
    .from(identityAudit)
    .orderBy(asc(identityAudit.timestamp), asc(identityAudit.id));

interface AssignInWorshipInput {
  volunteerId: string;
  status: 'draft' | 'pending' | 'cancelled';
}

/** An Assignment of the Volunteer in a Worship Shift on 2026-11-15, after NOW. */
async function assignInWorship({ volunteerId, status }: AssignInWorshipInput) {
  const at = (value: string) => parseInstant({ value });
  const cycle = await buildCycle({
    db,
    churchId: CHURCH,
    name: 'Novembro',
    startDate: '2026-11-01' as never,
    endDate: '2026-11-30' as never,
    state: 'open',
  });
  const event = await buildEvent({
    db,
    churchId: CHURCH,
    cycleId: cycle.id,
    title: 'Culto',
    start: at('2026-11-15T10:00:00.000Z'),
    end: at('2026-11-15T12:00:00.000Z'),
    status: 'scheduled',
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH,
    eventId: event.id,
    start: at('2026-11-15T10:00:00.000Z'),
    end: at('2026-11-15T12:00:00.000Z'),
  });
  const participation = await buildMinistryParticipation({
    db,
    churchId: CHURCH,
    ministryId: f.worship,
    eventId: event.id,
    state: 'published',
    eventTimeBlockIds: [block.id],
  });
  const shift = await buildShift({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    eventTimeBlockId: block.id,
    start: at('2026-11-15T10:00:00.000Z'),
    end: at('2026-11-15T12:00:00.000Z'),
  });
  const sector = await buildSector({
    db,
    churchId: CHURCH,
    ministryId: f.worship,
    name: 'Stage',
  });
  const requirement = await buildShiftRequirement({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    shiftId: shift.id,
    roleId: f.vocals,
    sectorId: sector.id,
    peopleNeeded: 1,
  });
  return buildAssignment({
    db,
    churchId: CHURCH,
    participationId: participation.id,
    shiftId: shift.id,
    volunteerId,
    roleId: f.vocals,
    shiftRequirementId: requirement.id,
    status,
  });
}

describe('POST /ministries/:ministryId/members (undo window)', () => {
  it('holds the "added" Notification for the shared undo window and answers when Desfazer stops being offered', async () => {
    const res = await add({ as: 'ada', member: 'pat' });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    const endsAt = addMilliseconds({
      instant: parseInstant({ value: NOW }),
      milliseconds: appConfig.undoWindow.lengthMs,
    });
    expect(body.notificationPending).toBe(true);
    expect(body.undoWindow).toEqual({
      undoKey: expect.any(String),
      endsAt: toDate({ instant: endsAt }).toISOString(),
    });
    const rows = await outbox();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      undoKey: body.undoWindow.undoKey,
      scheduledFor: toDate({ instant: endsAt }),
      status: 'pending',
      payload: {
        kind: 'ministry_added',
        to: { userId: 'pat', churchId: CHURCH },
        data: {
          membershipId: body.membershipId,
          ministryId: f.worship,
          actorId: 'ada',
        },
      },
    });
  });

  it('offers the same undo window for a self-add, holding no Notification', async () => {
    const res = await add({
      as: 'ada',
      member: 'ada',
      level: 'leader',
      roleIds: [],
    });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      notificationPending: false,
      undoWindow: {
        undoKey: expect.any(String),
        endsAt: '2026-11-03T12:00:10.000Z',
      },
    });
    expect(await outbox()).toEqual([]);
  });
});

describe('POST /ministries/:ministryId/members/:membershipId/undo', () => {
  it('within the window removes the membership, its Roles and the Volunteer profile the add created, and nothing is ever sent', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await membershipById(membershipId)).toBeUndefined();
    expect(await rolesOf(membershipId)).toEqual([]);
    expect(await profiles('pat')).toEqual([]);
    expect(await outbox()).toEqual([]);
    // Past the window, still nothing to deliver.
    setTestClock({ instant: parseInstant({ value: undoWindow.endsAt }) });
    expect(await outbox()).toEqual([]);
  });

  it('keeps a Volunteer profile that existed before the add, with its other memberships', async () => {
    const before = await memberships(volunteers.get('sid') ?? '');
    const { membershipId, undoWindow } = await added({
      as: 'lea',
      member: 'sid',
    });

    const res = await undo({
      as: 'lea',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await profiles('sid')).toEqual([{ id: volunteers.get('sid') }]);
    expect(await memberships(volunteers.get('sid') ?? '')).toEqual(before);
    expect(await outbox()).toEqual([]);
  });

  it('keeps the profile the add created when a later add placed it in another Ministry', async () => {
    const worship = await added({ as: 'ada', member: 'pat' });
    const kids = await added({
      as: 'ada',
      member: 'pat',
      ministryId: f.kids,
      roleIds: [f.teacher],
    });

    const res = await undo({
      as: 'ada',
      membershipId: worship.membershipId,
      undoKey: worship.undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    const [profile] = await profiles('pat');
    expect(profile).toBeDefined();
    expect(await memberships(profile?.id ?? '')).toEqual([
      { id: kids.membershipId, ministryId: f.kids },
    ]);
    // Only the Kids add is still on its way.
    const rows = await outbox();
    expect(rows.map((row) => row.undoKey)).toEqual([kids.undoWindow.undoKey]);
  });

  it('keeps the profile the add created while an Assignment points at it, and still removes the membership', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    const [profile] = await profiles('pat');
    const withdrawn = await assignInWorship({
      volunteerId: profile?.id ?? '',
      status: 'cancelled',
    });

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await membershipById(membershipId)).toBeUndefined();
    expect(await profiles('pat')).toEqual([{ id: profile?.id }]);
    expect(
      await db
        .select({ volunteerId: assignment.volunteerId })
        .from(assignment)
        .where(eq(assignment.id, withdrawn.id)),
    ).toEqual([{ volunteerId: profile?.id }]);
    const undone = (await audits()).find(
      ({ action }) => action === 'ministry_membership_add_undone',
    );
    expect(undone?.details).toMatchObject({ removedVolunteerProfile: false });
    expect(await outbox()).toEqual([]);
  });

  it('keeps both the add and the undo in the identity audit', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    setTestClock({
      instant: addMilliseconds({
        instant: parseInstant({ value: NOW }),
        milliseconds: 1000,
      }),
    });

    await undo({ as: 'ada', membershipId, undoKey: undoWindow.undoKey });

    const rows = await audits();
    expect(rows.map((row) => row.action)).toEqual([
      'ministry_membership_added',
      'ministry_membership_add_undone',
    ]);
    expect(rows[1]).toMatchObject({
      churchId: CHURCH,
      actorId: 'ada',
      subjectId: 'pat',
      correlationId: undoWindow.undoKey,
      timestamp: new Date('2026-11-03T12:00:01.000Z'),
      details: {
        churchMembershipId: memberId('pat'),
        ministryMembershipId: membershipId,
        ministryId: f.worship,
        removedVolunteerProfile: true,
      },
    });
    expect(rows[0]?.correlationId).toBe(undoWindow.undoKey);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED once the window has ended, changing nothing', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    setTestClock({ instant: parseInstant({ value: undoWindow.endsAt }) });

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('UNDO_WINDOW_CLOSED');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
    expect(await profiles('pat')).toHaveLength(1);
    expect(await outbox()).toHaveLength(1);
    expect((await audits()).map((row) => row.action)).toEqual([
      'ministry_membership_added',
    ]);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED for another window’s key', async () => {
    const { membershipId } = await added({ as: 'ada', member: 'pat' });
    const otherKey = '99999999-9999-4999-8999-999999999999';

    const wrongKey = await undo({ as: 'ada', membershipId, undoKey: otherKey });

    expect(wrongKey.statusCode).toBe(409);
    expect(wrongKey.json().error).toBe('UNDO_WINDOW_CLOSED');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
  });

  it('refuses another actor who manages the Ministry with 403, and hides it from one who does not with 404', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'lea',
      member: 'pat',
    });

    const otherAdmin = await undo({
      as: 'abe',
      membershipId,
      undoKey: undoWindow.undoKey,
    });
    const otherLeader = await undo({
      as: 'kim',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(otherAdmin.statusCode).toBe(403);
    expect(otherAdmin.json().error).toBe('FORBIDDEN');
    expect(otherLeader.statusCode).toBe(404);
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
    expect(await outbox()).toHaveLength(1);
  });

  it('tells a Ministry leader there is nothing to undo once the leader added has left, and undoes nothing', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
      level: 'leader',
      roleIds: [],
    });
    const asLeader = () =>
      undo({ as: 'lea', membershipId, undoKey: undoWindow.undoKey });
    const whileActive = await asLeader();
    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date(NOW) })
      .where(eq(ministryMembership.id, membershipId));

    const onceEnded = await asLeader();

    expect(whileActive.statusCode).toBe(403);
    expect(whileActive.json().error).toBe('FORBIDDEN');
    expect(onceEnded.statusCode).toBe(409);
    expect(onceEnded.json().error).toBe('UNDO_WINDOW_CLOSED');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
    expect(await outbox()).toHaveLength(1);
  });

  it('answers 404 for an unknown membership or one of another Ministry', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });

    const unknown = await undo({
      as: 'ada',
      membershipId: '88888888-8888-4888-8888-888888888888',
      undoKey: undoWindow.undoKey,
    });
    const elsewhere = await undo({
      as: 'ada',
      membershipId,
      ministryId: f.kids,
      undoKey: undoWindow.undoKey,
    });

    expect(unknown.statusCode).toBe(404);
    expect(elsewhere.statusCode).toBe(404);
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
  });

  it('cannot be undone twice', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    await undo({ as: 'ada', membershipId, undoKey: undoWindow.undoKey });

    const again = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(again.statusCode).toBe(404);
  });

  it('is refused while an upcoming Assignment already needs the membership, changing nothing', async () => {
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    const [profile] = await profiles('pat');
    await assignInWorship({ volunteerId: profile?.id ?? '', status: 'draft' });

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('UPCOMING_ASSIGNMENTS');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
    expect(await outbox()).toHaveLength(1);
  });
});

describe('POST /ministries/:ministryId/members/:membershipId/undo of a self-add', () => {
  const selfAdded = () =>
    added({ as: 'ada', member: 'ada', level: 'leader', roleIds: [f.vocals] });

  it('within the window removes the membership, its Roles and the Volunteer profile the add created, and nothing is ever sent', async () => {
    const { membershipId, undoWindow } = await selfAdded();

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await membershipById(membershipId)).toBeUndefined();
    expect(await rolesOf(membershipId)).toEqual([]);
    expect(await profiles('ada')).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it('keeps a Volunteer profile that existed before the add, with its other memberships', async () => {
    await serves({
      key: 'ada',
      ministryId: f.kids,
      level: 'volunteer',
      roleIds: [f.teacher],
    });
    const before = await memberships(volunteers.get('ada') ?? '');
    const { membershipId, undoWindow } = await selfAdded();

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await profiles('ada')).toEqual([{ id: volunteers.get('ada') }]);
    expect(await memberships(volunteers.get('ada') ?? '')).toEqual(before);
  });

  it('keeps both the add and the undo in the identity audit', async () => {
    const { membershipId, undoWindow } = await selfAdded();
    setTestClock({
      instant: addMilliseconds({
        instant: parseInstant({ value: NOW }),
        milliseconds: 1000,
      }),
    });

    await undo({ as: 'ada', membershipId, undoKey: undoWindow.undoKey });

    const rows = await audits();
    expect(rows.map((row) => row.action)).toEqual([
      'ministry_membership_added',
      'ministry_membership_add_undone',
    ]);
    expect(rows[1]).toMatchObject({
      churchId: CHURCH,
      actorId: 'ada',
      subjectId: 'ada',
      correlationId: undoWindow.undoKey,
      timestamp: new Date('2026-11-03T12:00:01.000Z'),
      details: {
        churchMembershipId: memberId('ada'),
        ministryMembershipId: membershipId,
        ministryId: f.worship,
        removedVolunteerProfile: true,
      },
    });
    expect(rows[0]?.correlationId).toBe(undoWindow.undoKey);
  });

  it('is refused with 409 UNDO_WINDOW_CLOSED once the window has ended, changing nothing', async () => {
    const { membershipId, undoWindow } = await selfAdded();
    setTestClock({ instant: parseInstant({ value: undoWindow.endsAt }) });

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('UNDO_WINDOW_CLOSED');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
    expect(await profiles('ada')).toHaveLength(1);
    expect(await outbox()).toEqual([]);
    expect((await audits()).map((row) => row.action)).toEqual([
      'ministry_membership_added',
    ]);
  });

  it('refuses another ChurchAdmin with 403: only the one who added themselves may undo', async () => {
    const { membershipId, undoWindow } = await selfAdded();

    const res = await undo({
      as: 'abe',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('FORBIDDEN');
    expect(await membershipById(membershipId)).toEqual({ id: membershipId });
  });
});

describe('POST /ministries/:ministryId/members/:membershipId/undo during an ask', () => {
  /** A Worship Schedule in December asking for availability: its one Shift needs Vocals. */
  async function asking() {
    const at = (value: string) => parseInstant({ value });
    const cycle = await buildCycle({
      db,
      churchId: CHURCH,
      name: 'Dezembro',
      startDate: '2026-12-01' as never,
      endDate: '2026-12-31' as never,
      state: 'open',
    });
    const event = await buildEvent({
      db,
      churchId: CHURCH,
      cycleId: cycle.id,
      title: 'Culto Dezembro',
      start: at('2026-12-06T10:00:00.000Z'),
      end: at('2026-12-06T12:00:00.000Z'),
      status: 'scheduled',
    });
    const block = await buildEventTimeBlock({
      db,
      churchId: CHURCH,
      eventId: event.id,
      start: at('2026-12-06T10:00:00.000Z'),
      end: at('2026-12-06T12:00:00.000Z'),
    });
    const participation = await buildMinistryParticipation({
      db,
      churchId: CHURCH,
      ministryId: f.worship,
      eventId: event.id,
      state: 'preparing',
      eventTimeBlockIds: [block.id],
    });
    const shift = await buildShift({
      db,
      churchId: CHURCH,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      start: at('2026-12-06T10:00:00.000Z'),
      end: at('2026-12-06T12:00:00.000Z'),
    });
    const sector = await buildSector({
      db,
      churchId: CHURCH,
      ministryId: f.worship,
      name: 'Stage Dezembro',
    });
    await buildShiftRequirement({
      db,
      churchId: CHURCH,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: f.vocals,
      sectorId: sector.id,
      peopleNeeded: 1,
    });
    await db.insert(availabilityAsk).values({
      churchId: CHURCH,
      ministryId: f.worship,
      cycleId: cycle.id,
      askedAt: new Date('2026-11-01T12:00:00.000Z'),
    });
    return { cycle, shift };
  }

  const checksOf = (cycleId: string) =>
    db
      .select({
        id: availabilityCheck.id,
        ministryMembershipId: availabilityCheck.ministryMembershipId,
        state: availabilityCheck.state,
        withdrawnAt: availabilityCheck.withdrawnAt,
      })
      .from(availabilityCheck)
      .where(eq(availabilityCheck.cycleId, cycleId))
      .orderBy(asc(availabilityCheck.id));

  it('takes back the check the add opened', async () => {
    const { cycle } = await asking();
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'pat',
    });
    expect(await checksOf(cycle.id)).toMatchObject([
      { ministryMembershipId: membershipId, withdrawnAt: null },
    ]);

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await checksOf(cycle.id)).toEqual([]);
  });

  it('puts the earlier check a rejoin reopened back on the ended membership, withdrawn, with its answers', async () => {
    const { cycle, shift } = await asking();
    // sid left Worship during this ask, after answering.
    const ended = await buildMinistryMembership({
      db,
      churchId: CHURCH,
      volunteerId: volunteers.get('sid') ?? '',
      ministryId: f.worship,
      ministryAccessLevel: 'volunteer',
      status: 'inactive',
      leftAt: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
      roleIds: [f.vocals],
    });
    const earlier = await buildAvailabilityCheck({
      db,
      churchId: CHURCH,
      cycleId: cycle.id,
      ministryMembershipId: ended.id,
      withdrawnAt: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
    });
    await buildUnavailableShift({
      db,
      churchId: CHURCH,
      availabilityCheckId: earlier.id,
      shiftId: shift.id,
    });
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'sid',
    });
    expect(await checksOf(cycle.id)).toEqual([
      {
        id: earlier.id,
        ministryMembershipId: membershipId,
        state: 'pending',
        withdrawnAt: null,
      },
    ]);

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await membershipById(membershipId)).toBeUndefined();
    expect(await checksOf(cycle.id)).toEqual([
      {
        id: earlier.id,
        ministryMembershipId: ended.id,
        state: 'pending',
        withdrawnAt: new Date(NOW),
      },
    ]);
    const answers = await db
      .select({ shiftId: unavailableShift.shiftId })
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, earlier.id));
    expect(answers).toEqual([{ shiftId: shift.id }]);
    const detailsOf = async (action: string) =>
      (await audits()).find((row) => row.action === action)?.details;
    expect(await detailsOf('ministry_membership_added')).toMatchObject({
      reopenedAvailabilityChecks: [
        { checkId: earlier.id, fromMinistryMembershipId: ended.id },
      ],
    });
    expect(await detailsOf('ministry_membership_add_undone')).toMatchObject({
      restoredAvailabilityCheckIds: [earlier.id],
    });
  });

  it('puts back the earlier check of a ChurchAdmin who rejoined by adding themselves', async () => {
    const { cycle, shift } = await asking();
    // ada left Worship during this ask, after answering.
    await serves({
      key: 'ada',
      ministryId: f.kids,
      level: 'volunteer',
      roleIds: [f.teacher],
    });
    const ended = await buildMinistryMembership({
      db,
      churchId: CHURCH,
      volunteerId: volunteers.get('ada') ?? '',
      ministryId: f.worship,
      ministryAccessLevel: 'volunteer',
      status: 'inactive',
      leftAt: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
      roleIds: [f.vocals],
    });
    const earlier = await buildAvailabilityCheck({
      db,
      churchId: CHURCH,
      cycleId: cycle.id,
      ministryMembershipId: ended.id,
      withdrawnAt: parseInstant({ value: '2026-11-02T10:00:00.000Z' }),
    });
    await buildUnavailableShift({
      db,
      churchId: CHURCH,
      availabilityCheckId: earlier.id,
      shiftId: shift.id,
    });
    const { membershipId, undoWindow } = await added({
      as: 'ada',
      member: 'ada',
      roleIds: [f.vocals],
    });
    expect(await checksOf(cycle.id)).toEqual([
      {
        id: earlier.id,
        ministryMembershipId: membershipId,
        state: 'pending',
        withdrawnAt: null,
      },
    ]);

    const res = await undo({
      as: 'ada',
      membershipId,
      undoKey: undoWindow.undoKey,
    });

    expect(res.statusCode).toBe(204);
    expect(await membershipById(membershipId)).toBeUndefined();
    expect(await checksOf(cycle.id)).toEqual([
      {
        id: earlier.id,
        ministryMembershipId: ended.id,
        state: 'pending',
        withdrawnAt: new Date(NOW),
      },
    ]);
    const answers = await db
      .select({ shiftId: unavailableShift.shiftId })
      .from(unavailableShift)
      .where(eq(unavailableShift.availabilityCheckId, earlier.id));
    expect(answers).toEqual([{ shiftId: shift.id }]);
    expect(await profiles('ada')).toEqual([{ id: volunteers.get('ada') }]);
    expect(await outbox()).toEqual([]);
  });
});
