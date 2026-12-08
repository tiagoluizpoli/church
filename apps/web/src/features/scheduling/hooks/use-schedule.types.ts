import type { ListSchedulesParams } from '@/infrastructure/api/churchAPI.schemas';

export interface ScheduleFilters
  extends Omit<ListSchedulesParams, 'cursor' | 'limit' | 'attention'> {
  /** The Schedules that need the leader (Home's Leadership list), in place of a stage. */
  attention?: true;
}

export interface UseScheduleListInput {
  filters: ScheduleFilters;
}

export interface UseScheduleInput {
  ministryId: string | undefined;
  cycleId: string | undefined;
  enabled?: boolean;
  /** False for a reader mounted under one that already keeps the summary fresh. */
  refetchOnMount?: boolean;
}
