import { ministry, ministryParticipation, sector, user } from '@church/db';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { eq, inArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistry, buildSector } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import { buildMinistryMembership } from '@/seeds/builders/volunteer';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import {
  createSchedulingManagers,
  seedRequirement,
  seedRole,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';

/**
 * The order a Volunteer sees: people's and places' names as a person reads them,
 * whatever their accents, capitals and spaces, with a blank name first. A
 * database collation that skips spaces would put "Anabela" before "Ana Maria".
 */
const READ_ORDER = [
  '',
  'ana',
  'Ana',
  'Ana',
  'Ana Maria',
  'Anabela',
  'Angela',
  'Ângela',
  'Zeca',
];
/** Seeded out of order, so an arrival order never passes for a sorted one. */
const SEEDED = [6, 2, 8, 0, 5, 3, 7, 1, 4].map((at) => READ_ORDER[at] ?? '');

const START = new Date('2026-10-12T13:00:00Z');
const END = new Date('2026-10-12T15:00:00Z');

const { volunteerManager } = createSchedulingManagers();

beforeEach(async () => {
  await resetSchedulingPhase3Db();
  setTestClock({
    instant: parseInstant({ value: '2026-10-01T12:00:00.000Z' }),
  });
});
afterEach(() => {
  resetClock();
});

let people = 0;

interface SeedPersonInput {
  churchId: string;
  ministryId: string;
  name: string;
  leader?: boolean;
}

async function seedPerson({ leader, name, ...input }: SeedPersonInput) {
  people += 1;
  const { volunteer } = await seedVolunteerMembership({
    ...input,
    name: name || 'Blank',
    email: `order-${people}@test.com`,
    ministryAccessLevel: leader ? 'leader' : 'volunteer',
  });
  const { userId, id } = volunteer;
  if (!name) await db.update(user).set({ name }).where(eq(user.id, userId));
  const { churchId } = input;
  await buildChurchMembership({ db, churchId, userId, accessLevel: 'member' });
  return { id, userId, name };
}

interface SeedPublishedInput {
  churchId: string;
  ministryId: string;
  cycleId: string;
  start?: Date;
  end?: Date;
}

/** One published Event of the Ministry, with one Shift. */
async function seedPublished({
  start = START,
  end = END,
  ...input
}: SeedPublishedInput) {
  const { churchId } = input;
  const graph = await createSchedulingPhase3EventGraph({
    ...input,
    title: 'Culto',
    start,
    end,
    status: 'scheduled',
  });
  const participationId = graph.participation.id;
  await db
    .update(ministryParticipation)
    .set({ state: 'published' })
    .where(eq(ministryParticipation.id, participationId));
  const shift = await seedShift({
    churchId,
    participationId,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: start,
    endTime: end,
    label: 'Manhã',
  });
  return { participationId, shiftId: shift.id, eventId: graph.event.id };
}

async function seedSchedule() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const { id: cycleId } = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Outubro',
    startDate: new Date('2026-10-01'),
    endDate: new Date('2026-10-31'),
    state: 'open',
  });
  const scope = { churchId, ministryId };
  const published = await seedPublished({ ...scope, cycleId });
  const role = await seedRole({ ...scope, name: 'Professor' });
  return { scope, cycleId, published, role };
}

type Schedule = Awaited<ReturnType<typeof seedSchedule>>;

/** Nine people in one place, seeded out of order; the last one seeded asks. */
async function seedRoster({ scope, published, role }: Schedule) {
  const { participationId, shiftId } = published;
  const requirement = await seedRequirement({
    churchId: scope.churchId,
    participationId,
    shiftId,
    roleId: role.id,
    peopleNeeded: SEEDED.length,
  });
  const seated = [];
  for (const name of SEEDED) {
    const person = await seedPerson({ ...scope, name });
    const { id: assignmentId } = await buildAssignment({
      db,
      churchId: scope.churchId,
      participationId,
      shiftId,
      volunteerId: person.id,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    seated.push({ ...person, assignmentId });
  }
  return seated;
}

interface AskInput {
  schedule: Schedule;
  person: { id: string; userId: string; assignmentId: string };
}

const detailOf = ({ schedule, person }: AskInput) =>
  volunteerManager.getAssignmentDetail({
    churchId: ChurchId.from(schedule.scope.churchId),
    assignmentId: AssignmentId.from(person.assignmentId),
    userId: UserId.from(person.userId),
    volunteerId: VolunteerId.from(person.id),
  });

interface AskScheduleInput {
  schedule: Schedule;
  volunteerId: string;
}

const ministryScheduleOf = ({ schedule, volunteerId }: AskScheduleInput) =>
  volunteerManager.getMinistrySchedule({
    churchId: ChurchId.from(schedule.scope.churchId),
    ministryId: MinistryId.from(schedule.scope.ministryId),
    cycleId: CycleId.from(schedule.cycleId),
    volunteerId: VolunteerId.from(volunteerId),
  });

interface EqualNamesInput {
  seated: {
    id: string;
    userId: string;
    name: string;
    assignmentId: string;
  }[];
}

/** The two people named "Ana", in the order of their ids. */
const equalNames = ({ seated }: EqualNamesInput) =>
  seated
    .filter(({ name }) => name === 'Ana')
    .sort((a, b) => (a.id < b.id ? -1 : 1));

describe('the order of an Assignment’s detail', () => {
  it('lists the people of a place by name, then id', async () => {
    const schedule = await seedSchedule();
    const seated = await seedRoster(schedule);
    const [first, second] = equalNames({ seated });
    if (!first || !second) throw new Error('Two people are named Ana.');

    for (const [person, at] of [
      [first, 2],
      [second, 3],
    ] as const) {
      const { roster } = await detailOf({ schedule, person });
      expect(roster.map(({ people }) => people)).toEqual([
        READ_ORDER.map((name, index) => ({
          name,
          isYou: index === at,
          photoUrl: null,
        })),
      ]);
    }
  });

  it('lists the places by Sector, then Role', async () => {
    const schedule = await seedSchedule();
    const { scope, published } = schedule;
    const { churchId } = scope;
    const [person] = await seedRoster(schedule);
    if (!person) throw new Error('Nobody is seated.');
    const roleNames = ['Anabela', 'Ângela', 'Ana Maria'];
    const roles = [];
    for (const name of roleNames)
      roles.push(await seedRole({ ...scope, name }));
    for (const name of ['Zeca', 'Ângela', 'Anabela', 'Ana Maria', 'angelo']) {
      const { id: sectorId } = await buildSector({ db, ...scope, name });
      for (const { id: roleId } of roles) {
        await seedRequirement({
          ...published,
          churchId,
          roleId,
          sectorId,
          peopleNeeded: 1,
        });
      }
    }

    const { roster } = await detailOf({ schedule, person });

    const places = roster.map(
      (place) => `${place.sectorName}/${place.roleName}`,
    );
    expect(places).toEqual([
      ...['Ana Maria', 'Anabela', 'Ângela', 'angelo'].flatMap((name) => [
        `${name}/Ana Maria`,
        `${name}/Anabela`,
        `${name}/Ângela`,
      ]),
      'Geral/Professor',
      'Zeca/Ana Maria',
      'Zeca/Anabela',
      'Zeca/Ângela',
    ]);
  });

  it('names the leader whose name comes first by character code, never a blank one', async () => {
    const schedule = await seedSchedule();
    const [person] = await seedRoster(schedule);
    if (!person) throw new Error('Nobody is seated.');
    for (const name of ['ana', '', 'Érica', 'Zé', 'Bruno', 'bruno', 'Bruno']) {
      await seedPerson({ ...schedule.scope, name, leader: true });
    }

    const { leaderName } = await detailOf({ schedule, person });

    // A person would read "ana" first; a capital's code comes before it.
    expect(leaderName).toBe('Bruno');
  });
});

describe('the order of a Ministry’s schedule', () => {
  it('lists the people of a place by name, then id', async () => {
    const schedule = await seedSchedule();
    const seated = await seedRoster(schedule);
    const [first, second] = equalNames({ seated });
    if (!first || !second) throw new Error('Two people are named Ana.');

    for (const [{ id, assignmentId }, at] of [
      [first, 2],
      [second, 3],
    ] as const) {
      const { events } = await ministryScheduleOf({
        schedule,
        volunteerId: id,
      });
      const rows = events.flatMap((event) => event.rows);
      expect(rows.map((row) => row.volunteerDisplayName)).toEqual(READ_ORDER);
      expect(rows.findIndex(({ isYou }) => isYou)).toBe(at);
      expect(rows[at]).toMatchObject({ assignmentId });
    }
  });

  it('lists the Sectors to filter by by name, then id', async () => {
    const schedule = await seedSchedule();
    const { scope, published, role } = schedule;
    const { id: volunteerId } = await seedPerson({ ...scope, name: 'Ana' });
    const sectorIds: string[] = [];
    const namedAna: string[] = [];
    for (const name of [
      'Zeca',
      'Ana',
      'Ângela',
      'Anabela',
      'Ana',
      'Ana Maria',
    ]) {
      const { id: sectorId } = await buildSector({ db, ...scope, name });
      // Two Sectors share a name only once one is archived.
      if (name === 'Ana') {
        namedAna.push(sectorId);
        await db
          .update(sector)
          .set({ archivedAt: START })
          .where(eq(sector.id, sectorId));
      }
      sectorIds.push(sectorId);
      await seedRequirement({
        ...published,
        churchId: scope.churchId,
        roleId: role.id,
        sectorId,
        peopleNeeded: 1,
      });
    }

    const { options } = await ministryScheduleOf({ schedule, volunteerId });

    expect(options.sectors.map(({ name }) => name)).toEqual([
      'Ana',
      'Ana',
      'Ana Maria',
      'Anabela',
      'Ângela',
      'Zeca',
    ]);
    const firstTwo = options.sectors.slice(0, 2).map(({ id }) => id);
    expect(firstTwo).toEqual(namedAna.sort());
  });

  it('lists the rows by Sector, then Role, each by name, as the filter does', async () => {
    const schedule = await seedSchedule();
    const { scope, published } = schedule;
    const { id: volunteerId } = await seedPerson({ ...scope, name: 'Ana' });
    // "_" sorts before a digit by name, and after it in the database's order.
    const roles = [];
    for (const name of ['Kids1', 'Kids_Baby'])
      roles.push(await seedRole({ ...scope, name }));
    for (const name of ['Kids1', 'Kids_Baby']) {
      const { id: sectorId } = await buildSector({ db, ...scope, name });
      for (const { id: roleId } of roles) {
        await seedRequirement({
          ...published,
          churchId: scope.churchId,
          roleId,
          sectorId,
          peopleNeeded: 1,
        });
      }
    }

    const { events, options } = await ministryScheduleOf({
      schedule,
      volunteerId,
    });

    const rows = events.flatMap((event) => event.rows);
    expect(
      rows.map(({ sectorName, roleName }) => `${sectorName}/${roleName}`),
    ).toEqual([
      'Kids_Baby/Kids_Baby',
      'Kids_Baby/Kids1',
      'Kids1/Kids_Baby',
      'Kids1/Kids1',
    ]);
    expect(options.sectors.map(({ name }) => name)).toEqual([
      'Kids_Baby',
      'Kids1',
    ]);
  });
});

describe('the order of My schedule', () => {
  it('lists the published Schedules by Ministry, then Cycle, then their first Event', async () => {
    const base = await seedSchedulingPhase3Base();
    const { churchAId: churchId, ministryAId } = base;
    const me = await seedPerson({
      churchId,
      ministryId: ministryAId,
      name: 'Eu',
    });
    // Cycles never overlap: each has its month, the two equal names in reverse.
    const cycles = [
      ['Anabela', '2026-10'],
      ['Ângela', '2026-11'],
      ['Ana Maria', '2026-12'],
      ['ana', '2027-01'],
      ['Igual', '2027-03'],
      ['Igual', '2027-02'],
    ] as const;
    const cycleIds: Record<string, string> = {};
    for (const [name, month] of cycles) {
      const { id } = await createSchedulingPhase3Cycle({
        churchId,
        name,
        startDate: new Date(`${month}-01`),
        endDate: new Date(`${month}-28`),
        state: 'open',
      });
      cycleIds[month] = id;
    }
    const ministries = ['Zeladoria', 'Ana Maria', 'Anabela', 'Ângela'];
    const ministryIds: string[] = [];
    for (const name of ministries) {
      const { id: ministryId } = await buildMinistry({ db, churchId, name });
      await buildMinistryMembership({
        db,
        churchId,
        ministryId,
        volunteerId: me.id,
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      });
      ministryIds.push(ministryId);
      for (const [month, cycleId] of Object.entries(cycleIds)) {
        const start = new Date(`${month}-12T13:00:00Z`);
        const end = new Date(`${month}-12T15:00:00Z`);
        await seedPublished({ churchId, ministryId, cycleId, start, end });
      }
    }

    const { schedules } = await volunteerManager.getPublishedSchedule({
      churchId: ChurchId.from(churchId),
      volunteerId: VolunteerId.from(me.id),
    });

    const inOrder = [
      '2027-01',
      '2026-12',
      '2026-10',
      '2026-11',
      '2027-02',
      '2027-03',
    ];
    expect(
      schedules.map(({ ministryName, cycleId }) => [ministryName, cycleId]),
    ).toEqual(
      ['Ana Maria', 'Anabela', 'Ângela', 'Zeladoria'].flatMap((name) =>
        inOrder.map((month) => [name, cycleIds[month]]),
      ),
    );
  });

  it('offers the Ministries by name, an archived one blank and first', async () => {
    const base = await seedSchedulingPhase3Base();
    const { churchAId: churchId, ministryAId } = base;
    const me = await seedPerson({
      churchId,
      ministryId: ministryAId,
      name: 'Eu',
    });
    const archived: string[] = [];
    for (const name of [
      'Zeladoria',
      'Gone',
      'Ângela',
      'Anabela',
      'Old',
      'ana',
      'Ana Maria',
    ]) {
      const { id: ministryId } = await buildMinistry({ db, churchId, name });
      await buildMinistryMembership({
        db,
        churchId,
        ministryId,
        volunteerId: me.id,
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      });
      if (['Gone', 'Old'].includes(name)) archived.push(ministryId);
    }
    await db
      .update(ministry)
      .set({ deletedAt: START })
      .where(inArray(ministry.id, archived));

    const { options } = await volunteerManager.getPublishedSchedule({
      churchId: ChurchId.from(churchId),
      volunteerId: VolunteerId.from(me.id),
    });

    const names = options.ministries.map(({ name }) => name);
    expect(names.filter((name) => !name.startsWith('Scheduling'))).toEqual([
      '',
      '',
      'ana',
      'Ana Maria',
      'Anabela',
      'Ângela',
      'Zeladoria',
    ]);
    const blank = options.ministries.slice(0, 2).map(({ id }) => id);
    expect(blank).toEqual(archived.sort());
  });

  it('lists upcoming Assignments by start, then id', async () => {
    const schedule = await seedSchedule();
    const { scope, cycleId, role } = schedule;
    const { churchId } = scope;
    const me = await seedPerson({ ...scope, name: 'Eu' });
    const seats: { id: string; start: string }[] = [];
    for (const hour of ['14', '13', '12', '13', '13']) {
      const start = `2026-10-12T${hour}:00:00.000Z`;
      const { participationId, shiftId } = await seedPublished({
        ...scope,
        cycleId,
        start: new Date(start),
      });
      const place = { churchId, participationId, shiftId, roleId: role.id };
      const requirement = await seedRequirement({ ...place, peopleNeeded: 1 });
      const { id } = await buildAssignment({
        db,
        ...place,
        volunteerId: me.id,
        shiftRequirementId: requirement.id,
        status: 'pending',
      });
      seats.push({ id, start });
    }

    const { assignments } = await volunteerManager.getPublishedSchedule({
      churchId: ChurchId.from(churchId),
      volunteerId: VolunteerId.from(me.id),
    });

    const key = ({ id, start }: { id: string; start: string }) => start + id;
    const expected = seats.sort((a, b) => (key(a) < key(b) ? -1 : 1));
    expect(assignments.map(({ assignmentId }) => assignmentId)).toEqual(
      expected.map(({ id }) => id),
    );
  });
});
