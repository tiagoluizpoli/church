import type { QueryKey } from '@tanstack/react-query';
import { CYCLE_BUILDER_QUERY_KEY } from '@/features/scheduling/hooks/use-cycle-builder';

/** Scheduling and availability reads that list a member as qualified, serving or answering. */
export const schedulingAccessReads: readonly QueryKey[] = [
  ['availability-checks'],
  ['availability-status'],
  ['my-availability'],
  CYCLE_BUILDER_QUERY_KEY,
  ['assign-cycle'],
  ['ministry-schedule'],
  ['volunteer-dashboard'],
];
