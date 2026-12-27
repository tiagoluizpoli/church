import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  assignment,
  ministrySchedulingSettings,
  shiftRequirement,
} from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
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
import { buildMinistry, buildSector } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { AssignControllers } from '@/tests/test-support/assign-controllers';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { countStatements } from '@/tests/test-support/statement-count';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const activeChurchResolver = { resolve: vi.fn() };
const authorityGuard = {
  decidePermission: vi.fn(),
  decidePermissionAnywhere: vi.fn(),
  decideMinistryPermission: vi.fn(),
  decideParticipationPermission: vi.fn(),
  decideShiftPermission: vi.fn(),
};

let app: FastifyTypedInstance;

beforeAll(async () => {
  const managers = createSchedulingManagers();
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new AssignControllers({
    sessionGateway: testSessionGateway(),
    ...managers.participationModules,
    assignmentManager: managers.assignmentManager,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: authorityGuard as never,
    schedulingAuthority: authorityGuard as never,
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

beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
  setTestClock({
    instant: parseInstant({ value: '2026-09-01T12:00:00.000Z' }),
  });
});

/** Sunday 13 September 2026, in UTC; the Church is in America/Sao_Paulo. */
const at = (time: string) => new Date(`2026-09-13T${time}:00.000Z`);

interface PlaceInput {
  ministryId: string;
  /** Shift bounds, `HH:mm` UTC. */
  shifts: readonly (readonly [string, string])[];
}

interface Place {
  shiftId: string;
  requirementId: string;
}

interface BookInput {
  volunteerId: string;
  place: Place;
  status?: 'draft' | 'pending' | 'cancelled';
}

interface MoveInput {
  assignmentId: string;
  place: Place;
}

interface SetWrapUpInput {
  ministryId: string;
  minutes: number;
}

/**
 * Church A with Ministry A, where the leader assigns, and two other
 * Ministries. Each Ministry's Shifts in one Event and block come from
 * `place`.
 */
async function seedWrapUp() {
  const seed = await seedSchedulingPhase3Base();
  mockGetSession.mockResolvedValue({
    user: { id: seed.adminUserId },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: seed.churchAId,
    volunteerId: seed.adminVolunteerId,
    autoSelected: false,
  });
  authorityGuard.decidePermission.mockResolvedValue({ allowed: true });
  authorityGuard.decidePermissionAnywhere.mockResolvedValue({ allowed: true });
  authorityGuard.decideMinistryPermission.mockResolvedValue({ allowed: true });
  authorityGuard.decideParticipationPermission.mockResolvedValue({
    allowed: true,
  });
  authorityGuard.decideShiftPermission.mockResolvedValue({ allowed: true });

  const churchId = seed.churchAId;
  const louvor = await buildMinistry({
    db: schedulingTestDb,
    id: randomUUID(),
    churchId,
    name: 'Louvor',
  });
  const midia = await buildMinistry({
    db: schedulingTestDb,
    id: randomUUID(),
    churchId,
    name: 'Mídia',
  });
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: 'September 2026',
    startDate: new Date('2026-09-01T00:00:00.000Z'),
    endDate: new Date('2026-10-01T00:00:00.000Z'),
    state: 'open',
  });
  const roles = new Map<string, string>();
  const targetRole = await seedRole({
    churchId,
    ministryId: seed.ministryAId,
    name: 'Greeter',
  });
  roles.set(seed.ministryAId, targetRole.id);

  /** One Event and block for the Ministry, with its Shifts, in order. */
  const place = async ({ ministryId, shifts }: PlaceInput) => {
    let roleId = roles.get(ministryId);
    if (!roleId) {
      roleId = (await seedRole({ churchId, ministryId, name: 'Usher' })).id;
      roles.set(ministryId, roleId);
    }
    const graph = await createSchedulingPhase3EventGraph({
      churchId,
      cycleId: cycle.id,
      ministryId,
      title: `Service ${randomUUID()}`,
      start: at('11:00'),
      end: at('20:00'),
      status: 'scheduled',
    });
    const places: Place[] = [];
    for (const [start, end] of shifts) {
      const shift = await seedShift({
        churchId,
        participationId: graph.participation.id,
        eventTimeBlockId: graph.eventTimeBlock.id,
        startTime: at(start),
        endTime: at(end),
        label: `${start}–${end}`,
      });
      const requirement = await seedRequirement({
        churchId,
        participationId: graph.participation.id,
        shiftId: shift.id,
        roleId,
        peopleNeeded: 5,
      });
      places.push({ shiftId: shift.id, requirementId: requirement.id });
    }
    return places;
  };

  const person = await seedVolunteerMembership({
    churchId,
    ministryId: seed.ministryAId,
    name: 'Ana Souza',
    email: 'ana-wrap-up@test.com',
  });
  await seedRoleQualification({
    churchId,
    membershipId: person.membership.id,
    roleId: targetRole.id,
  });

  const book = async ({ volunteerId, place, status }: BookInput) => {
    const [requirement] = await schedulingTestDb
      .select()
      .from(shiftRequirement)
      .where(eq(shiftRequirement.id, place.requirementId));
    return buildAssignment({
      db: schedulingTestDb,
      churchId,
      participationId: requirement?.participationId as string,
      shiftId: place.shiftId,
      volunteerId,
      roleId: requirement?.roleId as string,
      shiftRequirementId: place.requirementId,
      status: status ?? 'pending',
    });
  };

  const assign = async (target: Place) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/assign/shifts/${target.shiftId}/assignments`,
      payload: {
        volunteerId: person.volunteer.id,
        shiftRequirementId: target.requirementId,
      },
    });

  /** A second need of the same Role on the Shift, to move to. */
  const sibling = async (target: Place): Promise<Place> => {
    const [requirement] = await schedulingTestDb
      .select()
      .from(shiftRequirement)
      .where(eq(shiftRequirement.id, target.requirementId));
    const added = await seedRequirement({
      churchId,
      participationId: requirement?.participationId as string,
      shiftId: target.shiftId,
      roleId: requirement?.roleId as string,
      peopleNeeded: 5,
      sectorId: (
        await buildSector({
          db: schedulingTestDb,
          churchId,
          ministryId: seed.ministryAId,
          name: 'Side',
        })
      ).id,
    });
    return { shiftId: target.shiftId, requirementId: added.id };
  };

  const move = async ({ assignmentId, place }: MoveInput) =>
    app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${assignmentId}/move`,
      payload: { shiftRequirementId: place.requirementId },
    });

  const reassign = async (assignmentId: string) =>
    app.inject({
      method: 'PATCH',
      url: `/api/v1/assign/assignments/${assignmentId}/reassign`,
      payload: { volunteerId: person.volunteer.id },
    });

  return {
    sibling,
    move,
    reassign,
    adminVolunteerId: seed.adminVolunteerId,
    churchId,
    ministryAId: seed.ministryAId,
    louvorId: louvor.id,
    midiaId: midia.id,
    personId: person.volunteer.id,
    place,
    book,
    assign,
  };
}

async function setWrapUp({ ministryId, minutes }: SetWrapUpInput) {
  await schedulingTestDb
    .update(ministrySchedulingSettings)
    .set({ wrapUpMinutes: minutes })
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
}

async function deleteSettingsRow(ministryId: string) {
  await schedulingTestDb
    .delete(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
}

interface WrapUpWarningInput {
  ministryName: string;
  until: string;
}

function wrapUpWarning({ ministryName, until }: WrapUpWarningInput) {
  return {
    type: 'WRAP_UP',
    details: `Volunteer is still in ${ministryName}'s wrap-up time until ${until}`,
    ministryName,
    until,
  };
}

describe('WRAP_UP warning on manual assign', () => {
  it.each([
    ['14:00', true],
    ['14:29', true],
    ['14:30', false],
  ])('assigning into another Ministry’s window, a Shift starting at %s warns: %s', async (start, warns) => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 30 });
    const [, last] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [
        ['12:00', '13:00'],
        ['13:00', '14:00'],
      ],
    });
    await seed.book({ volunteerId: seed.personId, place: last as Place });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [[start, '16:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual(
      warns
        ? [
            wrapUpWarning({
              ministryName: 'Louvor',
              until: '2026-09-13T14:30:00.000Z',
            }),
          ]
        : [],
    );
    const saved = await schedulingTestDb
      .select({ id: assignment.id })
      .from(assignment)
      .where(
        and(
          eq(assignment.volunteerId, seed.personId),
          eq(assignment.shiftId, (target as Place).shiftId),
        ),
      );
    expect(saved).toHaveLength(1);
  });

  it('assigning to a Ministry’s last Shift warns when another Assignment starts inside its window', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.ministryAId, minutes: 45 });
    const [elsewhere] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['14:15', '15:00']],
    });
    await seed.book({ volunteerId: seed.personId, place: elsewhere as Place });
    const [, last] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [
        ['12:00', '13:00'],
        ['13:00', '14:00'],
      ],
    });

    const response = await seed.assign(last as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([
      wrapUpWarning({
        ministryName: 'Scheduling Ministry A',
        until: '2026-09-13T14:45:00.000Z',
      }),
    ]);
  });

  it('only the last Shift of a Ministry in a block has a window, in both directions', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 60 });
    await setWrapUp({ ministryId: seed.ministryAId, minutes: 60 });
    const louvor = await seed.place({
      ministryId: seed.louvorId,
      shifts: [
        ['12:00', '13:00'],
        ['13:30', '14:00'],
      ],
    });
    for (const place of louvor)
      await seed.book({ volunteerId: seed.personId, place });
    const [targetEarly] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [
        ['13:00', '13:20'],
        ['16:00', '17:00'],
      ],
    });

    const response = await seed.assign(targetEarly as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([]);
  });

  it('two Shifts of the same Ministry never warn, in either direction', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.ministryAId, minutes: 30 });
    const [firstBlockLast] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['13:00', '14:00']],
    });
    const [nextBlock] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:10', '15:00']],
    });
    await seed.book({
      volunteerId: seed.personId,
      place: firstBlockLast as Place,
    });

    const into = await seed.assign(nextBlock as Place);
    expect(into.statusCode).toBe(201);
    expect(into.json().warnings).toEqual([]);

    await schedulingTestDb
      .delete(assignment)
      .where(eq(assignment.volunteerId, seed.personId));
    await seed.book({ volunteerId: seed.personId, place: nextBlock as Place });
    const onLast = await seed.assign(firstBlockLast as Place);
    expect(onLast.statusCode).toBe(201);
    expect(onLast.json().warnings).toEqual([]);
  });

  it('warns once per window hit, earliest end first', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 120 });
    await setWrapUp({ ministryId: seed.midiaId, minutes: 30 });
    await setWrapUp({ ministryId: seed.ministryAId, minutes: 15 });
    const [louvor] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['12:00', '13:00']],
    });
    const [midia] = await seed.place({
      ministryId: seed.midiaId,
      shifts: [['13:00', '14:00']],
    });
    const [after] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['15:05', '16:00']],
    });
    for (const place of [louvor, midia, after])
      await seed.book({ volunteerId: seed.personId, place: place as Place });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:00', '15:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([
      wrapUpWarning({
        ministryName: 'Mídia',
        until: '2026-09-13T14:30:00.000Z',
      }),
      wrapUpWarning({
        ministryName: 'Louvor',
        until: '2026-09-13T15:00:00.000Z',
      }),
      wrapUpWarning({
        ministryName: 'Scheduling Ministry A',
        until: '2026-09-13T15:15:00.000Z',
      }),
    ]);
  });

  it('a cancelled Assignment has no window and is in no window', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 30 });
    await setWrapUp({ ministryId: seed.ministryAId, minutes: 30 });
    const [before] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['12:00', '13:00']],
    });
    const [after] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['14:10', '15:00']],
    });
    for (const place of [before, after])
      await seed.book({
        volunteerId: seed.personId,
        place: place as Place,
        status: 'cancelled',
      });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['13:00', '14:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([]);
  });

  it('a Ministry that is stopping still keeps its window', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 30 });
    await schedulingTestDb
      .update(ministrySchedulingSettings)
      .set({ stopRequestedAt: new Date('2026-08-30T12:00:00.000Z') })
      .where(eq(ministrySchedulingSettings.ministryId, seed.louvorId));
    const [last] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['13:00', '14:00']],
    });
    await seed.book({ volunteerId: seed.personId, place: last as Place });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:00', '15:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.json().warnings).toEqual([
      wrapUpWarning({
        ministryName: 'Louvor',
        until: '2026-09-13T14:30:00.000Z',
      }),
    ]);
  });

  it('with Wrap-up 0 nothing warns', async () => {
    const seed = await seedWrapUp();
    const [last] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['13:00', '14:00']],
    });
    const [after] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['15:00', '16:00']],
    });
    for (const place of [last, after])
      await seed.book({ volunteerId: seed.personId, place: place as Place });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:00', '15:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([]);
  });

  it('assigns, with no WRAP_UP, into a Ministry whose Scheduling settings row is missing', async () => {
    const seed = await seedWrapUp();
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:00', '15:00']],
    });
    // Nothing in the database keeps the row; the previous application can delete it.
    await deleteSettingsRow(seed.ministryAId);

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([]);
  });

  it('reads a missing settings row of the other Assignment as Wrap-up 0', async () => {
    const seed = await seedWrapUp();
    const [, last] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [
        ['12:00', '13:00'],
        ['13:00', '14:00'],
      ],
    });
    await seed.book({ volunteerId: seed.personId, place: last as Place });
    await deleteSettingsRow(seed.louvorId);
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:00', '16:00']],
    });

    const response = await seed.assign(target as Place);

    expect(response.statusCode).toBe(201);
    expect(response.json().warnings).toEqual([]);
  });

  it('reads the windows in the same statements for one and several Assignments', async () => {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 240 });
    await setWrapUp({ ministryId: seed.midiaId, minutes: 240 });
    const book = async (shifts: readonly (readonly [string, string])[]) => {
      for (const ministryId of [seed.louvorId, seed.midiaId]) {
        const places = await seed.place({ ministryId, shifts });
        for (const place of places)
          await seed.book({ volunteerId: seed.personId, place });
      }
    };
    await book([['11:00', '11:30']]);
    const [first, second] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [
        ['14:00', '14:30'],
        ['15:00', '15:30'],
      ],
    });

    const small = await countStatements({
      app,
      request: {
        method: 'POST',
        url: `/api/v1/assign/shifts/${(first as Place).shiftId}/assignments`,
        payload: {
          volunteerId: seed.personId,
          shiftRequirementId: (first as Place).requirementId,
        },
      },
    });
    await book([
      ['11:30', '12:00'],
      ['12:00', '12:30'],
    ]);
    const large = await countStatements({
      app,
      request: {
        method: 'POST',
        url: `/api/v1/assign/shifts/${(second as Place).shiftId}/assignments`,
        payload: {
          volunteerId: seed.personId,
          shiftRequirementId: (second as Place).requirementId,
        },
      },
    });

    expect(small.response.statusCode).toBe(201);
    expect(small.response.json().warnings).toHaveLength(2);
    expect(large.response.statusCode).toBe(201);
    expect(large.response.json().warnings).toHaveLength(4);
    expect(large.statements).toBe(small.statements);
  });
});

describe('WRAP_UP warning on move and replace', () => {
  async function seedInLouvorWindow() {
    const seed = await seedWrapUp();
    await setWrapUp({ ministryId: seed.louvorId, minutes: 30 });
    const [last] = await seed.place({
      ministryId: seed.louvorId,
      shifts: [['13:00', '14:00']],
    });
    await seed.book({ volunteerId: seed.personId, place: last as Place });
    const [target] = await seed.place({
      ministryId: seed.ministryAId,
      shifts: [['14:10', '16:00']],
    });
    return { ...seed, target: target as Place };
  }

  const expected = [
    wrapUpWarning({
      ministryName: 'Louvor',
      until: '2026-09-13T14:30:00.000Z',
    }),
  ];

  it('moving someone to another place warns, and still moves', async () => {
    const seed = await seedInLouvorWindow();
    const other = await seed.sibling(seed.target);
    const booked = await seed.book({
      volunteerId: seed.personId,
      place: seed.target,
    });

    const response = await seed.move({
      assignmentId: booked.id,
      place: other,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().assignment.shiftRequirementId).toBe(
      other.requirementId,
    );
    expect(response.json().warnings).toEqual(expected);
  });

  it('replacing someone warns about the new person', async () => {
    const seed = await seedInLouvorWindow();
    const booked = await seed.book({
      volunteerId: seed.adminVolunteerId,
      place: seed.target,
    });

    const response = await seed.reassign(booked.id);

    expect(response.statusCode).toBe(200);
    expect(response.json().assignment.volunteerId).toBe(seed.personId);
    expect(response.json().warnings).toEqual(expected);
  });
});
