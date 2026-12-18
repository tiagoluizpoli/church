import { ministrySchedulingSettings } from '@church/db';
import { and, asc, inArray, isNull } from 'drizzle-orm';
import type { SelectServingMinistryIdsInput } from './serving-ministries.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { withChurchIsolation } from '@/modules/core/infrastructure/repositories/helpers';

/**
 * The given Ministries serving Volunteer Scheduling (no stop asked for), in id
 * order, in one statement. Read after the Ministries' share lock, a stop saved
 * concurrently is either seen or waits for the caller.
 */
export async function selectServingMinistryIds({
  db,
  churchId,
  ministryIds,
}: SelectServingMinistryIdsInput): Promise<MinistryId[]> {
  if (ministryIds.length === 0) return [];
  // list-order: no id column; ministry_id is the table's primary key
  const rows = await db
    .select({ ministryId: ministrySchedulingSettings.ministryId })
    .from(ministrySchedulingSettings)
    .where(
      and(
        withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
        inArray(ministrySchedulingSettings.ministryId, ministryIds),
        isNull(ministrySchedulingSettings.stopRequestedAt),
      ),
    )
    .orderBy(asc(ministrySchedulingSettings.ministryId));
  return rows.map((row) => row.ministryId as MinistryId);
}
