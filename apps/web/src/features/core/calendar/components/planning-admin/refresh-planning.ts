import type {
  InvalidateQueryFilters,
  QueryClient,
} from '@tanstack/react-query';

interface RefreshPlanningInput {
  queryClient: QueryClient;
  cycleId: string;
  /** Further reads the change reaches beyond the calendar's own. */
  reads: readonly InvalidateQueryFilters[];
}

/** After an open Event or block changes: its Cycle and every read that follows the change. */
export function refreshPlanning({
  queryClient,
  cycleId,
  reads,
}: RefreshPlanningInput) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['cycle-details', cycleId] }),
    queryClient.invalidateQueries({ queryKey: ['cycles'] }),
    ...reads.map((filters) => queryClient.invalidateQueries(filters)),
  ]);
}
