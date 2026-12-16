import * as schema from '@church/db';
import { fromDate } from '@lunalabs/time';
import { drizzle } from 'drizzle-orm/node-postgres';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { DrizzleEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-event.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import type { ShiftRequirement } from '@/modules/scheduling/domain/entities/shift-requirement';
import { DrizzleShiftRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-shift.repository';
import { buildRole, buildSector } from '@/seeds/builders/ministry';
import {
  buildEventTimeBlock,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  schedulingTestPool,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

let statements = 0;
/** The scheduling test database, counting every statement it sends. */
const countedDb = drizzle(schedulingTestPool, {
  schema,
  logger: {
    logQuery: () => {
      statements += 1;
    },
  },
});

interface BlockInput {
  churchId: string;
  eventId: string;
  participationId: string;
  label: string;
  start: string;
  end: string;
}

async function blockWithShift({
  churchId,
  eventId,
  participationId,
  label,
  start,
  end,
}: BlockInput) {
  const block = await buildEventTimeBlock({
    db: schedulingTestDb,
    churchId,
    eventId,
    label,
    start: fromDate({ date: new Date(start) }),
    end: fromDate({ date: new Date(end) }),
  });
  const shift = await buildShift({
    db: schedulingTestDb,
    churchId,
    participationId,
    eventTimeBlockId: block.id,
    start: fromDate({ date: new Date(start) }),
    end: fromDate({ date: new Date(end) }),
  });
  return { block, shift };
}

interface RequirementView {
  sector: string | undefined;
  needed: number;
}

interface BlockView {
  label: string | undefined;
  requirements: RequirementView[];
}

interface ViewInput {
  blocks: EventTimeBlock[];
  requirements: ShiftRequirement[];
}

function view({ blocks, requirements }: ViewInput): BlockView[] {
  return blocks.map((block) => ({
    label: block.label ?? undefined,
    requirements: requirements
      .filter(({ eventTimeBlockId }) => eventTimeBlockId === block.id)
      .map((requirement) => ({
        sector: requirement.sectorName,
        needed: requirement.peopleNeeded,
      })),
  }));
}

interface ReadRequirementsInput {
  churchId: string;
  blocks: EventTimeBlock[];
}

/** Scheduling's read of the blocks' requirements: one statement. */
async function readRequirements({ churchId, blocks }: ReadRequirementsInput) {
  statements = 0;
  const requirements = await new DrizzleShiftRepository({
    db: countedDb,
  }).listRequirementsByEventTimeBlocks({
    churchId: ChurchId.from(churchId),
    eventTimeBlockIds: blocks.map(({ id }) => id),
  });
  expect(statements).toBe(1);
  return requirements;
}

describe('EventTimeBlock requirements, read by Scheduling in one batch (#1487 P12)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('groups each block its own requirements, in order, with a constant number of statements', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchId = seed.churchAId;
    const cycle = await createSchedulingPhase3Cycle({
      churchId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    // Created out of order: the read sorts Events and blocks by start.
    const evening = await createSchedulingPhase3EventGraph({
      churchId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Evening Service',
      start: new Date('2026-08-09T21:00:00.000Z'),
      end: new Date('2026-08-09T23:00:00.000Z'),
    });
    const morning = await createSchedulingPhase3EventGraph({
      churchId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Morning Service',
      start: new Date('2026-08-09T11:00:00.000Z'),
      end: new Date('2026-08-09T14:00:00.000Z'),
    });
    const late = await blockWithShift({
      churchId,
      eventId: morning.event.id,
      participationId: morning.participation.id,
      label: 'Late',
      start: '2026-08-09T13:00:00.000Z',
      end: '2026-08-09T14:00:00.000Z',
    });
    const early = await blockWithShift({
      churchId,
      eventId: morning.event.id,
      participationId: morning.participation.id,
      label: 'Early',
      start: '2026-08-09T11:30:00.000Z',
      end: '2026-08-09T12:30:00.000Z',
    });
    const night = await blockWithShift({
      churchId,
      eventId: evening.event.id,
      participationId: evening.participation.id,
      label: 'Night',
      start: '2026-08-09T21:30:00.000Z',
      end: '2026-08-09T22:30:00.000Z',
    });
    const child = {
      db: schedulingTestDb,
      churchId,
      ministryId: seed.ministryAId,
    };
    const role = await buildRole({ ...child, name: 'Usher' });
    const hall = await buildSector({ ...child, name: 'hall' });
    const entrance = await buildSector({ ...child, name: 'Entrance' });
    const requirement = {
      db: schedulingTestDb,
      churchId,
      roleId: role.id,
    };
    // Sectors sort case-insensitively: Entrance before hall.
    for (const [{ shift }, participationId, sectorId, peopleNeeded] of [
      [early, morning.participation.id, hall.id, 1],
      [early, morning.participation.id, entrance.id, 2],
      [late, morning.participation.id, entrance.id, 3],
      [night, evening.participation.id, hall.id, 4],
    ] as const) {
      await buildShiftRequirement({
        ...requirement,
        participationId,
        shiftId: shift.id,
        sectorId,
        peopleNeeded,
      });
    }
    const generated = { label: 'Generated Event time block', requirements: [] };
    const morningBlocks: BlockView[] = [
      generated,
      {
        label: 'Early',
        requirements: [
          { sector: 'Entrance', needed: 2 },
          { sector: 'hall', needed: 1 },
        ],
      },
      { label: 'Late', requirements: [{ sector: 'Entrance', needed: 3 }] },
    ];
    const eveningBlocks: BlockView[] = [
      generated,
      { label: 'Night', requirements: [{ sector: 'hall', needed: 4 }] },
    ];

    statements = 0;
    const cycleEvents = await new DrizzlePlanningEventRepository({
      db: countedDb,
    }).listCycleEvents({
      churchId: ChurchId.from(churchId),
      cycleId: CycleId.from(cycle.id),
    });
    expect(statements).toBe(2);
    const cycleRequirements = await readRequirements({
      churchId,
      blocks: cycleEvents.flatMap(({ eventTimeBlocks }) => eventTimeBlocks),
    });
    expect(
      cycleEvents.map((item) => ({
        title: item.event.title,
        blocks: view({
          blocks: item.eventTimeBlocks,
          requirements: cycleRequirements,
        }),
      })),
    ).toEqual([
      { title: 'Morning Service', blocks: morningBlocks },
      { title: 'Evening Service', blocks: eveningBlocks },
    ]);

    statements = 0;
    const withBlocks = await new DrizzleEventRepository({
      db: countedDb,
    }).getWithEventTimeBlocks({
      churchId: ChurchId.from(churchId),
      eventId: EventId.from(morning.event.id),
    });
    expect(statements).toBe(2);
    const { eventTimeBlocks: blocks } = withBlocks;
    expect(
      view({
        blocks,
        requirements: await readRequirements({ churchId, blocks }),
      }),
    ).toEqual(morningBlocks);

    statements = 0;
    const byEvent = await new DrizzleEventTimeBlockRepository({
      db: countedDb,
    }).listByEvent({
      churchId: ChurchId.from(churchId),
      eventId: EventId.from(morning.event.id),
    });
    expect(statements).toBe(1);
    expect(
      view({
        blocks: byEvent,
        requirements: await readRequirements({ churchId, blocks: byEvent }),
      }),
    ).toEqual(morningBlocks);
  });
});
