import {
  actuallyServes,
  cycle,
  event,
  eventTimeBlock,
  ministry,
  ministrySchedulingSettings,
} from '@church/db';
import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  notExists,
  type SQL,
  sql,
} from 'drizzle-orm';
import type {
  HasStoppedServingInput,
  SelectServingMinistryIdsInput,
  StopAskedForInput,
} from './serving-ministries.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { withChurchIsolation } from '@/modules/core/infrastructure/repositories/helpers';
import { workUnderWay } from '@/modules/core/infrastructure/repositories/work-under-way';

/**
 * The settings row of the Ministry that asked to stop serving Volunteer
 * Scheduling. The one rule for whether a Ministry serves: it does unless this
 * row exists, so a Ministry without its settings row serves.
 */
export function stopAskedFor({
  ministryId,
}: StopAskedForInput): SQL | undefined {
  return and(
    eq(ministrySchedulingSettings.ministryId, ministryId),
    isNotNull(ministrySchedulingSettings.stopRequestedAt),
  );
}

/**
 * Whether the outer query's `ministry` row has stopped: a stop asked for and no
 * work under way left. A Stopping one hasn't yet.
 */
export function hasStoppedServing({
  db,
  churchId,
  now,
}: HasStoppedServingInput): SQL<boolean> {
  const workLeft = db
    .select({ one: sql`1` })
    .from(actuallyServes)
    .innerJoin(
      eventTimeBlock,
      eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
    )
    .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
    .innerJoin(cycle, eq(cycle.id, event.cycleId))
    .where(workUnderWay({ churchId, ministryId: ministry.id, now }));
  const stopped = db
    .select({ one: sql`1` })
    .from(ministrySchedulingSettings)
    .where(
      and(
        stopAskedFor({ ministryId: ministry.id }),
        eq(ministrySchedulingSettings.churchId, churchId),
        notExists(workLeft),
      ),
    );
  return exists(stopped) as SQL<boolean>;
}

/**
 * The given Ministries of the Church serving Volunteer Scheduling, in id
 * order, in one statement. Read after the Ministries' share lock, a stop saved
 * concurrently is either seen or waits for the caller.
 */
export async function selectServingMinistryIds({
  db,
  churchId,
  ministryIds,
}: SelectServingMinistryIdsInput): Promise<MinistryId[]> {
  if (ministryIds.length === 0) return [];
  const rows = await db
    .select({ ministryId: ministry.id })
    .from(ministry)
    // Joined only to the row of a stop asked for: no row joined, it serves.
    .leftJoin(
      ministrySchedulingSettings,
      stopAskedFor({ ministryId: ministry.id }),
    )
    .where(
      and(
        withChurchIsolation({ table: ministry, churchId }),
        inArray(ministry.id, ministryIds),
        isNull(ministrySchedulingSettings.ministryId),
      ),
    )
    .orderBy(asc(ministry.id));
  return rows.map((row) => row.ministryId as MinistryId);
}
