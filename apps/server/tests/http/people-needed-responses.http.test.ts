import { env } from '@church/env/server';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type MatrixOperation,
  routeUrl,
} from '@/tests/http/authorization-matrix/matrix';
import { runRolledBack } from '@/tests/http/authorization-matrix/rolled-back-case';
import { cyclesRows } from '@/tests/http/authorization-matrix/rows/cycles.rows';
import { planningEventsRows } from '@/tests/http/authorization-matrix/rows/planning-events.rows';
import {
  findSchedulingTargets,
  type SchedulingTargets,
} from '@/tests/http/authorization-matrix/scheduling-targets';
import {
  buildMatrixWorld,
  type MatrixWorld,
} from '@/tests/http/authorization-matrix/world';
import { testDb } from '@/tests/integration/repositories/setup';
import { countStatements } from '@/tests/test-support/statement-count';

/** #1541 decision 7: the calendar operations that stop carrying people needed. */
const CALENDAR_OPERATIONS = [
  'getCycle',
  'createPlanningEvent',
  'updatePlanningEvent',
  'updatePlanningEventDetails',
  'movePlanningEvent',
  'editPlanningEvent',
  'movePlanningEventTimeBlock',
  'createPlanningEventTimeBlock',
  'updatePlanningEventTimeBlock',
];

interface BlockRequirement {
  id: string;
  eventTimeBlockId: string;
  roleId: string;
  sectorId: string;
  peopleNeeded: number;
  notes?: string;
}

interface NestedBlock {
  eventTimeBlock: { id: string; requirements: BlockRequirement[] };
}

interface StaffedBlock extends NestedBlock {
  shifts: {
    startTime: string;
    endTime: string;
    label?: string;
    requirements: { sectorId: string; roleId: string; peopleNeeded: number }[];
  }[];
}

interface EventsBody<Block> {
  events: { participation: { id: string }; eventTimeBlocks: Block[] }[];
}

let world: MatrixWorld;
let targets: SchedulingTargets;

beforeAll(async () => {
  world = await buildMatrixWorld();
  targets = await findSchedulingTargets(world);
}, 300_000);

afterAll(async () => {
  await world?.app.close();
});

function ownerHeaders() {
  const { cookie } = world.personas.churchOwner;
  return { origin: env.CORS_ORIGIN, cookie: cookie ?? '' };
}

/** Calls a matrix row's fixed target as the ChurchOwner. */
function callRow({
  method,
  route,
  request,
}: MatrixOperation<SchedulingTargets>) {
  const { params, body } = request(targets);
  return world.app.inject({
    method,
    url: routeUrl(route, params),
    headers: ownerHeaders(),
    ...(body === undefined ? {} : { payload: body as object }),
  });
}

/**
 * Every Ministry's people needed on the Cycle's blocks, by block: Sector name,
 * Role name, then id.
 */
async function storedRequirements(cycleId: string) {
  const { rows } = await testDb.execute<Record<string, unknown>>(sql`
    select sr.id, s.event_time_block_id, sr.role_id, sr.sector_id,
      sr.people_needed, sr.notes
    from shift_requirement sr
    join shift s on s.id = sr.shift_id
    join event_time_block b on b.id = s.event_time_block_id
    join event e on e.id = b.event_id
    join sector on sector.id = sr.sector_id
    join role on role.id = sr.role_id
    where e.cycle_id = ${cycleId}
    order by lower(sector.name), lower(role.name), sr.id`);
  const byBlock = new Map<string, BlockRequirement[]>();
  for (const row of rows) {
    const eventTimeBlockId = String(row.event_time_block_id);
    const own = byBlock.get(eventTimeBlockId) ?? [];
    own.push({
      id: String(row.id),
      eventTimeBlockId,
      roleId: String(row.role_id),
      sectorId: String(row.sector_id),
      peopleNeeded: Number(row.people_needed),
      ...(row.notes === null ? {} : { notes: String(row.notes) }),
    });
    byBlock.set(eventTimeBlockId, own);
  }
  return byBlock;
}

const prepareRequest = () => ({
  method: 'GET' as const,
  url: `/api/v1/prepare/cycles/${targets.upcomingCycleId}/participation?ministryId=${targets.kidsId}`,
  headers: ownerHeaders(),
});

const assignRequest = () => ({
  method: 'GET' as const,
  url: `/api/v1/assign/cycles/${targets.publishedCycleId}/builder?ministryId=${targets.kidsId}`,
  headers: ownerHeaders(),
});

describe('people needed on EventTimeBlock responses (#1689)', () => {
  it.each(CALENDAR_OPERATIONS)('%s returns blocks without them', async (id) => {
    const rows = [...cyclesRows.operations, ...planningEventsRows.operations];
    const row = rows.find(({ operationId }) => operationId === id);
    if (!row) throw new Error(`No matrix row for ${id}.`);

    const response = await runRolledBack({
      pool: world.appPool,
      run: () => callRow(row),
    });

    expect(response.statusCode).toBeLessThan(300);
    // A block is the only shape here with `placeAddressId`: the answer has one.
    expect(response.body).toContain('"placeAddressId"');
    expect(response.body).not.toContain('"requirements"');
  });

  it('Prepare returns every Ministry’s on each block, in order', async () => {
    const stored = await storedRequirements(targets.upcomingCycleId);

    const { response, statements } = await countStatements({
      app: world.app,
      request: prepareRequest(),
    });

    expect(response.statusCode).toBe(200);
    const { events } = response.json<EventsBody<NestedBlock>>();
    const blocks = events.flatMap(({ eventTimeBlocks }) => eventTimeBlocks);
    const nested = blocks.map(({ eventTimeBlock }) => eventTimeBlock);
    expect(nested.some(({ requirements }) => requirements.length > 1)).toBe(
      true,
    );
    expect(nested.map(({ requirements }) => requirements)).toEqual(
      nested.map(({ id }) => stored.get(id) ?? []),
    );
    // 27 since #1737: create-on-read reads whether Kids serves Scheduling once.
    expect(statements).toBe(27);
  });

  it('Assign returns every Ministry’s on each block, in order', async () => {
    const stored = await storedRequirements(targets.publishedCycleId);

    const { response, statements } = await countStatements({
      app: world.app,
      request: assignRequest(),
    });

    expect(response.statusCode).toBe(200);
    const { events } = response.json<EventsBody<NestedBlock>>();
    const blocks = events.flatMap(({ eventTimeBlocks }) => eventTimeBlocks);
    const nested = blocks.map(({ eventTimeBlock }) => eventTimeBlock);
    expect(nested.some(({ requirements }) => requirements.length > 1)).toBe(
      true,
    );
    expect(nested.map(({ requirements }) => requirements)).toEqual(
      nested.map(({ id }) => stored.get(id) ?? []),
    );
    expect(statements).toBe(36);
  });

  it('saving a preparation returns them on the block as they were before the save', async () => {
    const view = await world.app.inject(prepareRequest());
    const { events } = view.json<EventsBody<StaffedBlock>>();
    const participationId = targets.upcomingParticipationId;
    const block = events
      .filter(({ participation }) => participation.id === participationId)
      .flatMap(({ eventTimeBlocks }) => eventTimeBlocks)
      .find(({ shifts }) =>
        shifts.some(({ requirements }) => requirements.length > 0),
      );
    if (!block) throw new Error('Kids has no staffed block to save.');
    const { eventTimeBlock, shifts } = block;

    const response = await runRolledBack({
      pool: world.appPool,
      run: () =>
        world.app.inject({
          method: 'PUT',
          url: `/api/v1/prepare/participations/${participationId}/event-time-blocks/${eventTimeBlock.id}/preparation`,
          headers: ownerHeaders(),
          payload: {
            serves: true,
            shiftSplit: {
              kind: 'manual',
              spans: shifts.map(({ startTime, endTime, label }) => ({
                startTime,
                endTime,
                label,
              })),
            },
            headcounts: shifts.flatMap(({ requirements }, shiftIndex) =>
              requirements.map(({ sectorId, roleId, peopleNeeded }) => ({
                shiftIndex,
                sectorId,
                roleId,
                peopleNeeded: peopleNeeded + 1,
              })),
            ),
          },
        }),
    });

    expect(response.statusCode).toBe(200);
    const saved = response.json<StaffedBlock>();
    expect(
      saved.shifts.map(({ requirements }) =>
        requirements.map(({ peopleNeeded }) => peopleNeeded),
      ),
    ).toEqual(
      shifts.map(({ requirements }) =>
        requirements.map(({ peopleNeeded }) => peopleNeeded + 1),
      ),
    );
    // The block's own list is the saved one too, every Ministry's still in it.
    const { requirements } = saved.eventTimeBlock;
    expect(requirements).toHaveLength(eventTimeBlock.requirements.length);
    expect(requirements).toEqual(
      expect.arrayContaining(
        saved.shifts
          .flatMap((shift) => shift.requirements)
          .map(({ sectorId, roleId, peopleNeeded }) =>
            expect.objectContaining({ sectorId, roleId, peopleNeeded }),
          ),
      ),
    );
    expect({
      ...saved.eventTimeBlock,
      requirements: eventTimeBlock.requirements,
    }).toEqual(eventTimeBlock);
  });
});
