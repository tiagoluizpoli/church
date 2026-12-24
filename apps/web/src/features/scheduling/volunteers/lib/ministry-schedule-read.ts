import type {
  MinistryScheduleKeyInput,
  MinistryScheduleReadInput,
} from './ministry-schedule-read.types';
import { fetchAndCache } from './my-schedule-cache';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { volunteerApi } from '@/utils/api-instances';

/** The stored copy's key, so the Schedule opens offline after one online visit. */
export function ministryScheduleCacheKey({
  ministryId,
  cycleId,
}: MinistryScheduleKeyInput): string {
  return `ministry-schedule:${ministryId}:${cycleId}`;
}

/**
 * The page's and the breadcrumb's one fn: a shared query refetches with
 * whichever observer's fn it holds, so both must store the same copy.
 */
export function fetchMinistrySchedule({
  ministryId,
  cycleId,
  scope,
  filters = {},
}: MinistryScheduleReadInput): Promise<GetMinistrySchedule200> {
  return fetchAndCache({
    scope,
    key: ministryScheduleCacheKey({ ministryId, cycleId }),
    fetch: () =>
      volunteerApi.getMinistrySchedule(ministryId, {
        cycleId,
        ...filters,
        mine: filters.mine ? 'true' : undefined,
      }),
  });
}
