import type { z } from 'zod';
import type { myScheduleSearchSchema } from './my-schedule-filters';

export type MyScheduleFilters = z.infer<typeof myScheduleSearchSchema>;

export type GroupLevel = NonNullable<MyScheduleFilters['group']>[number];
