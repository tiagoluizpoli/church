import { ministry, ministrySchedulingSettings } from '@church/db';
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  type SQL,
} from 'drizzle-orm';
import type {
  SelectServingMinistryIdsInput,
  StopAskedForInput,
} from './serving-ministries.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { withChurchIsolation } from '@/modules/core/infrastructure/repositories/helpers';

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
