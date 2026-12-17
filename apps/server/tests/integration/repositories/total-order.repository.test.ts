import { eventGroupTemplate } from '@church/db';
import { parseInstant, parseTimeOfDay } from '@lunalabs/time';
import { inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { DrizzleEventGroupRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-event-group.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { DrizzleMinistrySchedulingSettingsRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-scheduling-settings.repository';
import { DrizzleSchedulingArchiveBlockers } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-archive-blockers';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
  buildVolunteerWithMembership,
} from '@/seeds/builders/volunteer';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  createSchedulingPhase3Cycle,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

const db = schedulingTestDb;

/** Fixed, ordered ids: `uuid(1)` sorts before `uuid(2)`. */
const uuid = (n: number) =>
  `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (value: string) => parseInstant({ value: `2026-08-${value}:00Z` });

// The reads the list-order guard's total-order rule touches. Rows are always
// inserted in an order that differs from the expected one, and every sort key
// is distinct, so these pass before and after the id tiebreaker.
async function seedBase() {
  const seed = await seedSchedulingPhase3Base();
  const cycle = await createSchedulingPhase3Cycle({
    churchId: seed.churchAId,
    name: 'Total order cycle',
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-09-01T00:00:00.000Z'),
  });
  return {
    seed,
    cycle,
    churchId: ChurchId.from(seed.churchAId),
    ministryId: MinistryId.from(seed.ministryAId),
  };
}

/** Ministries `uuid(n)` in Church A, inserted in the given order. */
async function seedMinistries(input: { churchId: string; ns: number[] }) {
  for (const n of input.ns) {
    await buildMinistry({
      db,
      churchId: input.churchId,
      id: uuid(n),
      name: `Ministry ${n}`,
    });
  }
}

async function seedEvent(input: {
  churchId: string;
  cycleId: string;
  id: string;
  start: string;
  status?: 'scheduled' | 'cancelled';
}) {
  return buildEvent({
    db,
    churchId: input.churchId,
    cycleId: input.cycleId,
    id: input.id,
    title: 'Service',
    start: at(input.start),
    end: at('30T23:00'),
    status: input.status ?? 'scheduled',
  });
}

describe('reads the total-order rule touches', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('listMinistryLeaderVolunteerIds returns active leaders by Ministry, then volunteer', async () => {
    const { seed, churchId } = await seedBase();
    const churchAId = seed.churchAId;
    await seedMinistries({ churchId: churchAId, ns: [2, 1] });
    for (const [volunteer, ministry, level, status] of [
      [13, 2, 'leader', 'active'],
      [12, 1, 'leader', 'active'],
      [11, 2, 'leader', 'active'],
      [14, 1, 'volunteer', 'active'],
      [15, 1, 'leader', 'inactive'],
    ] as const) {
      await buildVolunteerWithMembership({
        db,
        churchId: churchAId,
        ministryId: uuid(ministry),
        name: `Volunteer ${volunteer}`,
        email: `volunteer${volunteer}@test.com`,
        volunteerId: uuid(volunteer),
        ministryAccessLevel: level,
        status,
      });
    }
    const repo = new DrizzleAvailabilityCheckRepository({ db });
    const rows = await repo.listMinistryLeaderVolunteerIds({
      churchId,
      ministryIds: [MinistryId.from(uuid(2)), MinistryId.from(uuid(1))],
    });
    expect(rows).toEqual([
      { ministryId: uuid(1), volunteerId: uuid(12) },
      { ministryId: uuid(2), volunteerId: uuid(11) },
      { ministryId: uuid(2), volunteerId: uuid(13) },
    ]);
  });

  it('listAdminUserIds returns the Church admins by user id', async () => {
    const { churchId, seed } = await seedBase();
    for (const [userId, accessLevel] of [
      ['admin-c', 'admin'],
      ['member-b', 'member'],
      ['admin-a', 'admin'],
    ] as const) {
      await buildUser({
        db,
        id: userId,
        name: userId,
        email: `${userId}@test.com`,
      });
      await buildChurchMembership({
        db,
        churchId: seed.churchAId,
        userId,
        accessLevel,
      });
    }
    const repo = new DrizzleChurchRepository({ db });
    expect(await repo.listAdminUserIds({ id: churchId })).toEqual([
      'admin-a',
      'admin-c',
      seed.adminUserId,
    ]);
  });

  it('findSetup returns groups by position, each group’s templates by position', async () => {
    const { churchId, ministryId, seed } = await seedBase();
    for (const n of [3, 2, 1]) {
      await buildEventTemplate({
        db,
        churchId: seed.churchAId,
        id: uuid(n),
        name: `Template ${n}`,
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [],
      });
    }
    const repo = new DrizzleEventGroupRepository({
      db,
      ministrySchedulingSettingsRepository:
        new DrizzleMinistrySchedulingSettingsRepository({ db }),
    });
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      repo.replaceSetup({
        churchId,
        ministryId,
        catchAllName: 'Others',
        groups: [
          { name: 'Second by id', templateIds: [uuid(3), uuid(1)] },
          { name: 'Empty', templateIds: [] },
          { name: 'Last', templateIds: [uuid(2)] },
        ],
        tx,
      }),
    );
    expect(await repo.findSetup({ churchId, ministryId })).toEqual({
      catchAllName: 'Others',
      groups: [
        {
          name: 'Second by id',
          templates: [
            { id: uuid(3), name: 'Template 3' },
            { id: uuid(1), name: 'Template 1' },
          ],
        },
        { name: 'Empty', templates: [] },
        { name: 'Last', templates: [{ id: uuid(2), name: 'Template 2' }] },
      ],
    });
  });

  it('findSetup breaks tied template positions by id', async () => {
    const { churchId, ministryId, seed } = await seedBase();
    for (const n of [3, 2, 1]) {
      await buildEventTemplate({
        db,
        churchId: seed.churchAId,
        id: uuid(n),
        name: `Template ${n}`,
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [],
      });
    }
    const repo = new DrizzleEventGroupRepository({
      db,
      ministrySchedulingSettingsRepository:
        new DrizzleMinistrySchedulingSettingsRepository({ db }),
    });
    await new DrizzleUnitOfWork({ db }).run((tx) =>
      repo.replaceSetup({
        churchId,
        ministryId,
        catchAllName: null,
        groups: [{ name: 'Tied', templateIds: [uuid(3), uuid(2), uuid(1)] }],
        tx,
      }),
    );
    // The schema lets templates share a position in a group: all three at 0.
    await db
      .update(eventGroupTemplate)
      .set({ position: 0 })
      .where(inArray(eventGroupTemplate.eventTemplateId, [uuid(2), uuid(1)]));
    const setup = await repo.findSetup({ churchId, ministryId });
    expect(setup.groups[0]?.templates.map((template) => template.id)).toEqual([
      uuid(1),
      uuid(2),
      uuid(3),
    ]);
  });

  describe('event template blocks', () => {
    // Blocks inserted with orders 2, 0, 1: expected uuid(2), uuid(3), uuid(1).
    async function seedTemplate() {
      const base = await seedBase();
      await buildEventTemplate({
        db,
        churchId: base.seed.churchAId,
        id: uuid(10),
        name: 'Sunday',
        recurrence: { kind: 'weekly', weekdays: [0] },
        blocks: [
          [1, 2],
          [2, 0],
          [3, 1],
        ].map(([n, order]) => ({
          id: uuid(n as number),
          label: `Block ${n}`,
          startTime: parseTimeOfDay({ value: '09:00' }),
          endTime: parseTimeOfDay({ value: '10:00' }),
          order,
        })),
      });
      return { ...base, templateId: EventTemplateId.from(uuid(10)) };
    }

    it('getUsage returns blocks by template order', async () => {
      const { churchId, templateId } = await seedTemplate();
      const repo = new DrizzleEventTemplateRepository({ db });
      expect(await repo.getUsage({ churchId, templateId })).toEqual({
        templateId,
        ministryCount: 0,
        blocks: [
          { blockId: uuid(2), ministryCount: 0 },
          { blockId: uuid(3), ministryCount: 0 },
          { blockId: uuid(1), ministryCount: 0 },
        ],
      });
    });

    it('getById returns blocks by template order', async () => {
      const { churchId, templateId } = await seedTemplate();
      const repo = new DrizzleEventTemplateRepository({ db });
      const template = await repo.getById({ churchId, templateId });
      expect(template.blocks.map((block) => block.id)).toEqual([
        uuid(2),
        uuid(3),
        uuid(1),
      ]);
    });
  });

  it('listInclusions returns a participation’s inclusions by event time block', async () => {
    const { seed, cycle, churchId } = await seedBase();
    const churchAId = seed.churchAId;
    const event = await seedEvent({
      churchId: churchAId,
      cycleId: cycle.id,
      id: uuid(20),
      start: '02T09:00',
    });
    for (const n of [23, 21, 22]) {
      await buildEventTimeBlock({
        db,
        churchId: churchAId,
        eventId: event.id,
        id: uuid(n),
        start: at('02T09:00'),
        end: at('02T10:00'),
      });
    }
    const participation = await buildMinistryParticipation({
      db,
      churchId: churchAId,
      ministryId: seed.ministryAId,
      eventId: event.id,
      state: 'preparing',
      eventTimeBlockIds: [uuid(23), uuid(21), uuid(22)],
    });
    const repo = new DrizzleMinistryParticipationRepository({ db });
    const inclusions = await repo.listInclusions({
      churchId,
      participationId: MinistryParticipationId.from(participation.id),
    });
    expect(
      inclusions.map(({ participationId, eventTimeBlockId }) => ({
        participationId,
        eventTimeBlockId,
      })),
    ).toEqual(
      [uuid(21), uuid(22), uuid(23)].map((eventTimeBlockId) => ({
        participationId: participation.id,
        eventTimeBlockId,
      })),
    );
  });

  it('listCycleCancellations returns cancelled Events and the shifts of their requirements by id', async () => {
    const { seed, cycle, churchId } = await seedBase();
    const churchAId = seed.churchAId;
    const ministryId = seed.ministryAId;
    const role = await buildRole({
      db,
      churchId: churchAId,
      ministryId,
      name: 'Usher',
    });
    const door = await buildSector({
      db,
      churchId: churchAId,
      ministryId,
      name: 'Door',
    });
    const hall = await buildSector({
      db,
      churchId: churchAId,
      ministryId,
      name: 'Hall',
    });
    for (const n of [32, 31]) {
      await seedEvent({
        churchId: churchAId,
        cycleId: cycle.id,
        id: uuid(n),
        start: '02T09:00',
        status: 'cancelled',
      });
    }
    const block = await buildEventTimeBlock({
      db,
      churchId: churchAId,
      eventId: uuid(32),
      start: at('02T09:00'),
      end: at('02T12:00'),
    });
    const participation = await buildMinistryParticipation({
      db,
      churchId: churchAId,
      ministryId,
      eventId: uuid(32),
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    for (const n of [35, 34]) {
      await buildShift({
        db,
        churchId: churchAId,
        participationId: participation.id,
        eventTimeBlockId: block.id,
        id: uuid(n),
        start: at('02T09:00'),
        end: at('02T12:00'),
      });
    }
    // Shift 35 has two requirements, so it is listed twice.
    for (const [shiftId, sector] of [
      [uuid(35), door],
      [uuid(34), door],
      [uuid(35), hall],
    ] as const) {
      await buildShiftRequirement({
        db,
        churchId: churchAId,
        participationId: participation.id,
        shiftId,
        roleId: role.id,
        sectorId: sector.id,
        peopleNeeded: 1,
      });
    }
    const repo = new DrizzleShiftRepository({ db });
    expect(
      await repo.listCycleCancellations({
        churchId,
        cycleIds: [CycleId.from(cycle.id)],
      }),
    ).toEqual([
      {
        cycleId: cycle.id,
        eventIds: [uuid(31), uuid(32)],
        shiftIds: [uuid(34), uuid(35), uuid(35)],
      },
    ]);
  });

  it('listRoleArchiveBlockers returns a Role’s requirements by Event start, then Event, then block', async () => {
    const { seed, cycle, churchId } = await seedBase();
    const churchAId = seed.churchAId;
    const ministryId = seed.ministryAId;
    const role = await buildRole({
      db,
      churchId: churchAId,
      ministryId,
      name: 'Usher',
    });
    const sector = await buildSector({
      db,
      churchId: churchAId,
      ministryId,
      name: 'Door',
    });
    // Event 42 starts first; event 41 has two blocks, inserted 44, 43.
    for (const [eventId, start, blockIds] of [
      [41, '03T09:00', [44, 43]],
      [42, '02T09:00', [45]],
    ] as const) {
      const event = await seedEvent({
        churchId: churchAId,
        cycleId: cycle.id,
        id: uuid(eventId),
        start,
      });
      const participation = await buildMinistryParticipation({
        db,
        churchId: churchAId,
        ministryId,
        eventId: event.id,
        state: 'preparing',
        eventTimeBlockIds: [],
      });
      for (const blockId of blockIds) {
        const block = await buildEventTimeBlock({
          db,
          churchId: churchAId,
          eventId: event.id,
          id: uuid(blockId),
          start: at(start),
          end: at('30T22:00'),
        });
        const shift = await buildShift({
          db,
          churchId: churchAId,
          participationId: participation.id,
          eventTimeBlockId: block.id,
          start: at(start),
          end: at('30T22:00'),
        });
        await buildShiftRequirement({
          db,
          churchId: churchAId,
          participationId: participation.id,
          shiftId: shift.id,
          roleId: role.id,
          sectorId: sector.id,
          peopleNeeded: 1,
        });
      }
    }
    const repo = new DrizzleSchedulingArchiveBlockers({ db });
    const blockers = await new DrizzleUnitOfWork({ db }).run((tx) =>
      repo.listRoleArchiveBlockers({
        churchId,
        roleId: RoleId.from(role.id),
        now: at('01T00:00'),
        tx,
      }),
    );
    expect(blockers).toEqual(
      [
        [42, 45],
        [41, 43],
        [41, 44],
      ].map(([eventId, blockId]) => ({
        kind: 'requirement',
        ministryId,
        ministryName: 'Scheduling Ministry A',
        cycleId: cycle.id,
        cycleName: 'Total order cycle',
        eventId: uuid(eventId as number),
        eventTimeBlockId: uuid(blockId as number),
      })),
    );
  });

  describe('volunteer memberships', () => {
    it('listMemberMinistryIds returns a volunteer’s active Ministries by id', async () => {
      const { seed, churchId } = await seedBase();
      const churchAId = seed.churchAId;
      await seedMinistries({ churchId: churchAId, ns: [3, 1, 2] });
      for (const [ministry, status] of [
        [3, 'active'],
        [1, 'active'],
        [2, 'inactive'],
      ] as const) {
        await buildMinistryMembership({
          db,
          churchId: churchAId,
          volunteerId: seed.adminVolunteerId,
          ministryId: uuid(ministry),
          ministryAccessLevel: 'volunteer',
          status,
          roleIds: [],
        });
      }
      const repo = new DrizzleVolunteerRepository({ db });
      expect(
        await repo.listMemberMinistryIds({
          churchId,
          volunteerId: VolunteerId.from(seed.adminVolunteerId),
        }),
      ).toEqual([seed.ministryAId, uuid(1), uuid(3)].toSorted());
    });

    it('listMinistryMemberships returns members by volunteer, each with roles by id', async () => {
      const { seed, churchId } = await seedBase();
      const churchAId = seed.churchAId;
      await seedMinistries({ churchId: churchAId, ns: [1] });
      for (const n of [3, 1, 2]) {
        await buildRole({
          db,
          churchId: churchAId,
          ministryId: uuid(1),
          id: uuid(50 + n),
          name: `Role ${n}`,
        });
      }
      for (const [volunteer, level] of [
        [62, 'leader'],
        [61, 'volunteer'],
      ] as const) {
        await buildVolunteerWithMembership({
          db,
          churchId: churchAId,
          ministryId: uuid(1),
          name: `Volunteer ${volunteer}`,
          email: `volunteer${volunteer}@test.com`,
          volunteerId: uuid(volunteer),
          ministryAccessLevel: level,
          roleIds: [uuid(53), uuid(51), uuid(52)],
        });
      }
      const repo = new DrizzleVolunteerRepository({ db });
      expect(
        await repo.listMinistryMemberships({
          churchId,
          ministryId: MinistryId.from(uuid(1)),
        }),
      ).toEqual([
        {
          volunteerId: uuid(61),
          qualifiedRoleIds: [uuid(51), uuid(52), uuid(53)],
          ministryAccessLevel: 'volunteer',
        },
        {
          volunteerId: uuid(62),
          qualifiedRoleIds: [uuid(51), uuid(52), uuid(53)],
          ministryAccessLevel: 'leader',
        },
      ]);
    });

    it('listActiveLeaderUserIds returns a Ministry’s active leaders by user id', async () => {
      const { seed, churchId } = await seedBase();
      const churchAId = seed.churchAId;
      await seedMinistries({ churchId: churchAId, ns: [1] });
      for (const [userId, level, status] of [
        ['leader-c', 'leader', 'active'],
        ['volunteer-b', 'volunteer', 'active'],
        ['leader-a', 'leader', 'active'],
        ['leader-d', 'leader', 'inactive'],
      ] as const) {
        await buildVolunteerWithMembership({
          db,
          churchId: churchAId,
          ministryId: uuid(1),
          name: userId,
          email: `${userId}@test.com`,
          userId,
          ministryAccessLevel: level,
          status,
        });
      }
      const repo = new DrizzleVolunteerRepository({ db });
      expect(
        await repo.listActiveLeaderUserIds({
          churchId,
          ministryId: MinistryId.from(uuid(1)),
        }),
      ).toEqual(['leader-a', 'leader-c']);
    });

    it('listActiveMinistryLeaderships returns leaderships by user id, then Ministry', async () => {
      const { seed, churchId } = await seedBase();
      const churchAId = seed.churchAId;
      await seedMinistries({ churchId: churchAId, ns: [2, 1] });
      await buildUser({
        db,
        id: 'leader-a',
        name: 'Leader A',
        email: 'leader-a@test.com',
      });
      const leader = await buildVolunteer({
        db,
        churchId: churchAId,
        id: uuid(70),
        userId: 'leader-a',
      });
      for (const ministry of [2, 1]) {
        await buildMinistryMembership({
          db,
          churchId: churchAId,
          volunteerId: leader.id,
          ministryId: uuid(ministry),
          ministryAccessLevel: 'leader',
          roleIds: [],
        });
      }
      const repo = new DrizzleVolunteerRepository({ db });
      expect(await repo.listActiveMinistryLeaderships({ churchId })).toEqual([
        { userId: 'leader-a', ministryId: uuid(1) },
        { userId: 'leader-a', ministryId: uuid(2) },
        { userId: seed.adminUserId, ministryId: seed.ministryAId },
      ]);
    });
  });
});
