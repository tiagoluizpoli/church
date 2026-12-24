import type { MinistryScheduleFilters } from './ministry-schedule-filters.types';
import type { MyScheduleCacheScope } from './my-schedule-cache.types';

export interface MinistryScheduleKeyInput {
  ministryId: string;
  cycleId: string;
}

export interface MinistryScheduleReadInput extends MinistryScheduleKeyInput {
  /** Null keeps no copy on the device, as for a filtered read. */
  scope: MyScheduleCacheScope | null;
  filters?: MinistryScheduleFilters;
}
