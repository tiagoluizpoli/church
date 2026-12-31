import type { z } from 'zod';
import type { ministryScheduleSearchSchema } from './ministry-schedule-filters';

export type MinistryScheduleSearch = z.infer<
  typeof ministryScheduleSearchSchema
>;

/** The filters the server applies; `from` is only the way back. */
export type MinistryScheduleFilters = Omit<MinistryScheduleSearch, 'from'>;
