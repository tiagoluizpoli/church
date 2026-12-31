import {
  assignment,
  ministryMembership,
  ministryParticipation,
  swapRequest,
} from '@church/db';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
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
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import { buildMinistryMembership } from '@/seeds/builders/volunteer';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { createRequestAuthorityGuard } from '@/tests/test-support/request-authority';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import {
  FOREIGN_IMAGE,
  photoKeyOf,
  photoUrlOf,
  setAccountImage,
} from '@/tests/test-support/stored-account-image';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);
let app: FastifyTypedInstance;
const ROOT = '/api/v1/volunteer/assignments';
const at = (value: string) =>
  setTestClock({ instant: parseInstant({ value }) });

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new VolunteerSchedulingController({
    authorityGuard: createRequestAuthorityGuard(),
    sessionGateway: testSessionGateway(),
    volunteerManager: createSchedulingManagers().volunteerManager,
    activeChurchResolver: new DbActiveChurchResolver({
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      membershipRepository: new DrizzleChurchMembershipRepository({ db }),
    }),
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
beforeEach(async () => {
  vi.resetAllMocks();
  resetClock();
  await resetSchedulingPhase3Db();
});

async function seedVolunteer({
  churchId,
  ministryId,
  name,
  email,
  leader,
}: {
  churchId: string;
  ministryId: string;
  name: string;
  email: string;
  leader?: boolean;
}) {
  const member = await seedVolunteerMembership({
    churchId,
    ministryId,
    name,
    email,
    ministryAccessLevel: leader ? 'leader' : 'volunteer',
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: member.volunteer.userId,
    accessLevel: 'member',
  });
  return member;
}

async function seedGraph() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const period = await createSchedulingPhase3Cycle({
    churchId,
    name: 'October',
    startDate: new Date('2026-10-01'),
    endDate: new Date('2026-10-31'),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId: period.id,
    title: 'Sunday Service',
    start: new Date('2026-10-12T13:00:00Z'),
    end: new Date('2026-10-12T15:00:00Z'),
    status: 'scheduled',
  });
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(eq(ministryParticipation.id, graph.participation.id));
  const shift = await seedShift({
    churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: new Date('2026-10-12T13:00:00Z'),
    endTime: new Date('2026-10-12T15:00:00Z'),
    label: 'Morning',
  });
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const requirement = await seedRequirement({
    churchId,
    participationId: graph.participation.id,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 3,
  });
  const me = await seedVolunteer({
    churchId,
    ministryId,
    name: 'Maria Souza Lima',
    email: 'maria@test.com',
  });
  const other = await seedVolunteer({
    churchId,
    ministryId,
    name: 'Joao Pereira',
    email: 'joao@test.com',
  });
  const leader = await seedVolunteer({
    churchId,
    ministryId,
    name: 'Ana Leader',
    email: 'ana@test.com',
    leader: true,
  });
  const assign = (volunteerId: string) =>
    buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
  const mine = await assign(me.volunteer.id);
  const theirs = await assign(other.volunteer.id);
  const signIn = (userId: string) =>
    getSession.mockResolvedValue({
      user: { id: userId },
      session: { activeOrganizationId: churchId },
    } as never);
  signIn(me.volunteer.userId);
  return {
    base,
    churchId,
    ministryId,
    period,
    graph,
    shift,
    role,
    requirement,
    me,
    other,
    leader,
    mine,
    theirs,
    signIn,
  };
}

describe('Volunteer Assignment detail', () => {
  it('returns facts, grouped roster with the caller flagged, Open slots and the leader name', async () => {
    const { mine, ministryId, period, graph } = await seedGraph();
    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      assignmentId: mine.id,
      eventId: graph.event.id,
      eventTitle: 'Sunday Service',
      startTime: '2026-10-12T13:00:00.000Z',
      endTime: '2026-10-12T15:00:00.000Z',
      arrivalTime: null,
      cycleId: period.id,
      ministryId,
      ministryName: 'Scheduling Ministry A',
      sectorName: 'Geral',
      roleName: 'Teacher',
      leaderName: 'Ana Leader',
      roster: [
        {
          sectorName: 'Geral',
          roleName: 'Teacher',
          // Alphabetical for everyone; the caller is flagged, not moved first.
          people: [
            { name: 'Joao Pereira', isYou: false, photoUrl: null },
            { name: 'Maria Souza Lima', isYou: true, photoUrl: null },
          ],
          openCount: 1,
        },
      ],
      leftSchedule: false,
      swapRequest: null,
      replacing: null,
    });
  });

  it('gives each person on the roster their photo, and nothing else about them', async () => {
    const {
      mine,
      me,
      other,
      leader,
      churchId,
      graph,
      shift,
      role,
      requirement,
    } = await seedGraph();
    await buildAssignment({
      db,
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      volunteerId: leader.volunteer.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    const myUserId = me.volunteer.userId;
    await setAccountImage({ userId: myUserId, image: photoKeyOf(myUserId) });
    await setAccountImage({
      userId: other.volunteer.userId,
      image: FOREIGN_IMAGE,
    });
    at('2026-10-12T12:00:00Z');

    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });

    // Exactly these three fields: no id, and never the key.
    expect(response.json().roster[0].people).toEqual([
      { name: 'Ana Leader', isYou: false, photoUrl: null },
      { name: 'Joao Pereira', isYou: false, photoUrl: null },
      {
        name: 'Maria Souza Lima',
        isYou: true,
        photoUrl: photoUrlOf(myUserId),
      },
    ]);
    expect(response.body).not.toContain(FOREIGN_IMAGE);
  });

  it('gives no photos once the Shift has ended, since Home no longer shows that team', async () => {
    const { mine, me, other } = await seedGraph();
    await setAccountImage({
      userId: me.volunteer.userId,
      image: photoKeyOf(me.volunteer.userId),
    });
    await setAccountImage({
      userId: other.volunteer.userId,
      image: photoKeyOf(other.volunteer.userId),
    });
    at('2026-10-12T15:00:00Z');

    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().roster[0].people).toEqual([
      { name: 'Joao Pereira', isYou: false, photoUrl: null },
      { name: 'Maria Souza Lima', isYou: true, photoUrl: null },
    ]);
  });

  it('exposes no contact details', async () => {
    const { mine } = await seedGraph();
    const text = (
      await app.inject({ method: 'GET', url: `${ROOT}/${mine.id}` })
    ).body;
    expect(text).not.toContain('@test.com');
  });

  it('is 404 for another Volunteer, a cancelled Assignment, an unpublished Schedule and an unknown id', async () => {
    const { theirs, mine, graph } = await seedGraph();
    const get = (id: string) =>
      app.inject({ method: 'GET', url: `${ROOT}/${id}` });
    expect((await get(theirs.id)).statusCode).toBe(404);
    expect((await get('99999999-9999-4999-8999-999999999999')).statusCode).toBe(
      404,
    );
    // A malformed id fails validation (#1221).
    const malformed = await get('not-a-uuid');
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json().error).toBe('VALIDATION_ERROR');

    await db
      .update(assignment)
      .set({ status: 'cancelled' })
      .where(eq(assignment.id, mine.id));
    expect((await get(mine.id)).statusCode).toBe(404);
    await db
      .update(assignment)
      .set({ status: 'pending' })
      .where(eq(assignment.id, mine.id));
    expect((await get(mine.id)).statusCode).toBe(200);

    await db
      .update(ministryParticipation)
      .set({ state: 'preparing' })
      .where(eq(ministryParticipation.id, graph.participation.id));
    expect((await get(mine.id)).statusCode).toBe(404);
  });

  it('is 401 without a session', async () => {
    const { mine } = await seedGraph();
    getSession.mockResolvedValue(null);
    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });
    expect(response.statusCode).toBe(401);
  });

  it('is 403 for a Church Member who does not serve in a Ministry', async () => {
    const { mine, churchId, signIn } = await seedGraph();
    const outsider = await buildUser({
      db,
      id: 'outsider-user',
      name: 'Outsider',
      email: 'outsider@test.com',
    });
    await buildChurchMembership({
      db,
      churchId,
      userId: outsider.id,
      accessLevel: 'member',
    });
    signIn(outsider.id);
    const response = await app.inject({
      method: 'GET',
      url: `${ROOT}/${mine.id}`,
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('Volunteer Assignment detail after a cover (#1456)', () => {
  /** Maria asked to swap and Ana covered it: the request recorded the spot, then her Assignment went. */
  async function coverMine() {
    const graph = await seedGraph();
    const { churchId, mine, me, leader, shift, role, requirement } = graph;
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: mine.id,
      status: 'covered',
      note: 'Vou viajar com a família',
      reply: 'Boa viagem',
      raisedBy: me.volunteer.userId,
      raisedAt: new Date('2026-10-01T10:00:00Z'),
      closedBy: leader.volunteer.userId,
      closedAt: new Date('2026-10-02T10:00:00Z'),
      lookingBy: leader.volunteer.userId,
      lookingSince: new Date('2026-10-01T11:00:00Z'),
      shiftId: shift.id,
      roleId: role.id,
      sectorId: requirement.sectorId,
    });
    await db.delete(assignment).where(eq(assignment.id, mine.id));
    return graph;
  }
  const get = (id: string) =>
    app.inject({ method: 'GET', url: `${ROOT}/${id}` });

  it('still answers its requester, read-only with the covered status and no seat of theirs, until the Shift ends', async () => {
    const { mine, ministryId, period, graph } = await coverMine();
    at('2026-10-12T14:59:00Z');

    const response = await get(mine.id);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      assignmentId: mine.id,
      eventId: graph.event.id,
      eventTitle: 'Sunday Service',
      startTime: '2026-10-12T13:00:00.000Z',
      endTime: '2026-10-12T15:00:00.000Z',
      arrivalTime: null,
      cycleId: period.id,
      ministryId,
      ministryName: 'Scheduling Ministry A',
      sectorName: 'Geral',
      roleName: 'Teacher',
      leaderName: 'Ana Leader',
      roster: [
        {
          sectorName: 'Geral',
          roleName: 'Teacher',
          people: [{ name: 'Joao Pereira', isYou: false, photoUrl: null }],
          openCount: 2,
        },
      ],
      leftSchedule: true,
      // Never the looking mark or who resolved it.
      swapRequest: {
        id: expect.any(String),
        status: 'covered',
        note: 'Vou viajar com a família',
        reply: 'Boa viagem',
        raisedAt: '2026-10-01T10:00:00.000Z',
        keptAt: null,
        lookingLeaderName: null,
      },
      replacing: null,
    });
  });

  it('gives the requester no photos of the team they left, not even a pictured Replacement', async () => {
    const { mine, theirs, other } = await coverMine();
    await db
      .update(swapRequest)
      .set({
        replacementVolunteerId: other.volunteer.id,
        replacementAssignmentId: theirs.id,
      })
      .where(eq(swapRequest.status, 'covered'));
    await setAccountImage({
      userId: other.volunteer.userId,
      image: photoKeyOf(other.volunteer.userId),
    });
    at('2026-10-12T14:59:00Z');

    const response = await get(mine.id);

    expect(response.statusCode).toBe(200);
    expect(response.json().roster[0].people).toEqual([
      { name: 'Joao Pereira', isYou: false, photoUrl: null },
    ]);
  });

  it('keeps the requester on the Schedule while the cover can still be undone, as the notice does', async () => {
    const { mine } = await coverMine();
    await db
      .update(swapRequest)
      .set({
        undoKey: crypto.randomUUID(),
        undoEndsAt: new Date('2026-10-12T12:00:10Z'),
      })
      .where(eq(swapRequest.status, 'covered'));
    at('2026-10-12T12:00:00Z');

    const body = (await get(mine.id)).json();

    expect(body).toMatchObject({
      leftSchedule: false,
      swapRequest: { status: 'open', reply: null },
    });
  });

  it('tells the Replacement they stepped into a swap: who arranged it and the leader’s message, never who asked or why (#1521)', async () => {
    const { theirs, other, signIn } = await coverMine();
    await db
      .update(swapRequest)
      .set({
        placedMessage: 'Obrigada por cobrir',
        replacementVolunteerId: other.volunteer.id,
        replacementAssignmentId: theirs.id,
      })
      .where(eq(swapRequest.status, 'covered'));
    at('2026-10-12T12:00:00Z');
    signIn(other.volunteer.userId);

    const body = (await get(theirs.id)).json();

    expect(body.swapRequest).toBeNull();
    expect(body.replacing).toEqual({
      arrangedByName: 'Ana Leader',
      message: 'Obrigada por cobrir',
    });
    expect(JSON.stringify(body)).not.toMatch(/Maria|viajar/);
  });

  it('says nothing to the Replacement while the cover can still be undone (#1521)', async () => {
    const { theirs, other, signIn } = await coverMine();
    await db
      .update(swapRequest)
      .set({
        replacementAssignmentId: theirs.id,
        undoEndsAt: new Date('2026-10-12T12:00:10Z'),
      })
      .where(eq(swapRequest.status, 'covered'));
    at('2026-10-12T12:00:00Z');
    signIn(other.volunteer.userId);

    expect((await get(theirs.id)).json().replacing).toBeNull();
  });

  it('gives today’s 404 once the Shift has ended, and to anyone else', async () => {
    const { mine, other, signIn } = await coverMine();
    at('2026-10-12T15:00:00Z');
    expect((await get(mine.id)).statusCode).toBe(404);

    at('2026-10-12T12:00:00Z');
    signIn(other.volunteer.userId);
    expect((await get(mine.id)).statusCode).toBe(404);
  });

  it('gives today’s 404 to a requester who left the Ministry, still a Volunteer elsewhere in the Church (#2074)', async () => {
    const { mine, me, churchId } = await coverMine();
    const elsewhere = await buildMinistry({ db, churchId, name: 'Music' });
    await buildMinistryMembership({
      db,
      churchId,
      ministryId: elsewhere.id,
      volunteerId: me.volunteer.id,
      ministryAccessLevel: 'volunteer',
      roleIds: [],
    });
    at('2026-10-12T12:00:00Z');
    expect((await get(mine.id)).statusCode).toBe(200);

    await db
      .update(ministryMembership)
      .set({ status: 'inactive', leftAt: new Date() })
      .where(eq(ministryMembership.id, me.membership.id));
    expect((await get(mine.id)).statusCode).toBe(404);
  });

  it('gives today’s 404 for a removed Assignment whose request was not covered', async () => {
    const { mine } = await coverMine();
    await db
      .update(swapRequest)
      .set({ status: 'withdrawn' })
      .where(eq(swapRequest.assignmentId, mine.id));
    at('2026-10-12T12:00:00Z');
    expect((await get(mine.id)).statusCode).toBe(404);
  });

  it('after a board move, shows the new spot with the covered status', async () => {
    const { churchId, ministryId, graph, mine, me, leader, shift, role } =
      await seedGraph();
    const later = await seedShift({
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      startTime: new Date('2026-10-12T14:00:00Z'),
      endTime: new Date('2026-10-12T15:00:00Z'),
      label: 'Late',
    });
    const usher = await seedRole({ churchId, ministryId, name: 'Usher' });
    const laterRequirement = await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: later.id,
      roleId: usher.id,
      peopleNeeded: 2,
    });
    await db.insert(swapRequest).values({
      churchId,
      assignmentId: mine.id,
      status: 'covered',
      note: 'Vou viajar com a família',
      raisedBy: me.volunteer.userId,
      closedBy: leader.volunteer.userId,
      closedAt: new Date('2026-10-02T10:00:00Z'),
      shiftId: shift.id,
      roleId: role.id,
      sectorId: laterRequirement.sectorId,
    });
    await db
      .update(assignment)
      .set({
        shiftId: later.id,
        roleId: usher.id,
        shiftRequirementId: laterRequirement.id,
      })
      .where(eq(assignment.id, mine.id));
    at('2026-10-12T12:00:00Z');

    const response = await get(mine.id);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      assignmentId: mine.id,
      startTime: '2026-10-12T14:00:00.000Z',
      roleName: 'Usher',
      roster: [
        {
          sectorName: 'Geral',
          roleName: 'Usher',
          people: [{ name: 'Maria Souza Lima', isYou: true, photoUrl: null }],
          openCount: 1,
        },
      ],
      leftSchedule: false,
      swapRequest: { status: 'covered', reply: null },
    });
  });
});

describe('Volunteer Assignment detail: the shared “Vou ver” mark (#1527)', () => {
  const get = async (id: string) =>
    (await app.inject({ method: 'GET', url: `${ROOT}/${id}` })).json();
  const lookingOf = async (id: string) =>
    (await get(id)).swapRequest?.lookingLeaderName;

  async function raiseMine() {
    const graph = await seedGraph();
    const { churchId, mine, me, leader } = graph;
    const [row] = await db
      .insert(swapRequest)
      .values({
        churchId,
        assignmentId: mine.id,
        status: 'open',
        note: 'Vou viajar com a família',
        raisedBy: me.volunteer.userId,
        raisedAt: new Date('2026-10-01T10:00:00Z'),
        lookingBy: leader.volunteer.userId,
        lookingSince: new Date('2026-10-01T11:00:00Z'),
      })
      .returning();
    const update = (values: Partial<typeof swapRequest.$inferInsert>) =>
      db
        .update(swapRequest)
        .set(values)
        .where(eq(swapRequest.id, (row as NonNullable<typeof row>).id));
    at('2026-10-05T12:00:00Z');
    return { ...graph, update };
  }

  it('names only the holder of a shared mark on an open request, with no id or time', async () => {
    const { mine, update } = await raiseMine();
    expect(await lookingOf(mine.id)).toBeNull();

    await update({ lookingShared: true });
    expect((await get(mine.id)).swapRequest).toEqual({
      id: expect.any(String),
      status: 'open',
      note: 'Vou viajar com a família',
      reply: null,
      raisedAt: '2026-10-01T10:00:00.000Z',
      keptAt: null,
      lookingLeaderName: 'Ana Leader',
    });
  });

  it('follows a takeover, and is null once the mark is cleared', async () => {
    const { base, mine, update } = await raiseMine();
    await update({ lookingBy: base.adminUserId, lookingShared: true });
    expect(await lookingOf(mine.id)).toBe('Scheduling Admin');

    await update({ lookingBy: null, lookingSince: null, lookingShared: false });
    expect(await lookingOf(mine.id)).toBeNull();
  });

  it('is null once the request closes or expires, and back after an undo inside the Undo window', async () => {
    const { mine, update } = await raiseMine();
    await update({ lookingShared: true });

    // Kept, its Undo window still open: the requester still reads it as sent.
    await update({
      status: 'kept',
      closedAt: new Date('2026-10-05T11:59:00Z'),
      undoKey: crypto.randomUUID(),
      undoEndsAt: new Date('2026-10-05T12:05:00Z'),
    });
    expect(await lookingOf(mine.id)).toBe('Ana Leader');

    at('2026-10-05T12:06:00Z');
    expect(await lookingOf(mine.id)).toBeNull();
    for (const status of ['covered', 'withdrawn'] as const) {
      await update({ status });
      expect(await lookingOf(mine.id)).toBeNull();
    }

    // Undone: open again with its mark kept.
    await update({
      status: 'open',
      closedAt: null,
      undoKey: null,
      undoEndsAt: null,
    });
    expect(await lookingOf(mine.id)).toBe('Ana Leader');

    at('2026-10-12T13:00:00Z');
    expect((await get(mine.id)).swapRequest).toMatchObject({
      status: 'expired',
      lookingLeaderName: null,
    });
  });

  it('never reaches the Replacement', async () => {
    const { mine, theirs, other, signIn, update } = await raiseMine();
    await update({
      lookingShared: true,
      status: 'covered',
      replacementVolunteerId: other.volunteer.id,
    });
    expect(await lookingOf(mine.id)).toBeNull();

    signIn(other.volunteer.userId);
    expect((await get(theirs.id)).swapRequest).toBeNull();
  });
});
