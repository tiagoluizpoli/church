import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { isForbiddenError } from './is-forbidden-error';
import {
  getSelectedCycleIdOrThrow,
  isNotFoundError,
} from './planning-admin.utils';
import { TEMPLATE_LIST_QUERY_KEY } from './template-query-keys';
import type {
  SelectCycleInput,
  UsePlanningAdminResult,
} from './use-planning-admin.types';
import { usePlanningAdminMutations } from './use-planning-admin-mutations';
import { ENTRY_GATE_STALE_TIME_MS } from '@/shared/utils/entry-gate-cache';
import { adminApi } from '@/utils/api-instances';

export type {
  SelectCycleInput,
  UsePlanningAdminResult,
} from './use-planning-admin.types';

export function usePlanningAdmin(): UsePlanningAdminResult {
  const queryClient = useQueryClient();
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);

  const cyclesQuery = useQuery({
    queryKey: ['cycles'],
    queryFn: () => adminApi.listCycles(),
    staleTime: ENTRY_GATE_STALE_TIME_MS,
  });
  const templatesQuery = useQuery({
    queryKey: TEMPLATE_LIST_QUERY_KEY,
    queryFn: () => adminApi.listEventTemplates(),
    meta: { showsOwnError: true },
  });
  const cycleDetailsQuery = useQuery({
    queryKey: ['cycle-details', selectedCycleId],
    queryFn: () =>
      adminApi.getCycle(getSelectedCycleIdOrThrow({ selectedCycleId })),
    meta: { showsOwnError: true },
    enabled: Boolean(selectedCycleId),
  });

  const cycles = cyclesQuery.data?.cycles ?? [];
  const templates = templatesQuery.data?.templates ?? [];
  // A refetch that finds the Cycle gone must not leave its old data on screen.
  const cycleDetails = isNotFoundError({ error: cycleDetailsQuery.error })
    ? undefined
    : cycleDetailsQuery.data;
  const selectedCycle = cycleDetails?.cycle ?? null;
  const cycleEvents = cycleDetails?.events ?? [];

  const isAccessDenied = useMemo(
    () =>
      isForbiddenError({ error: cyclesQuery.error }) ||
      isForbiddenError({ error: templatesQuery.error }),
    [cyclesQuery.error, templatesQuery.error],
  );
  const handleSelectCycle = useCallback(
    ({ cycleId }: SelectCycleInput) => setSelectedCycleId(cycleId),
    [],
  );

  const mutationHandlers = usePlanningAdminMutations({
    queryClient,
    selectedCycleId,
  });

  return {
    isAccessDenied,
    cycles,
    cycleCounts: cyclesQuery.data?.counts ?? null,
    cycleNext: cyclesQuery.data?.next ?? null,
    templates,
    selectedCycleId,
    selectedCycle,
    cycleEvents,
    plannedCounts: cycleDetails?.counts ?? null,
    cyclesLoading: cyclesQuery.isLoading,
    cyclesError: cyclesQuery.isError && !isAccessDenied,
    refetchCycles: () => void cyclesQuery.refetch(),
    templatesLoading: templatesQuery.isLoading,
    cycleDetailsLoading: cycleDetailsQuery.isLoading,
    cycleDetailsError: cycleDetailsQuery.error,
    refetchCycleDetails: () => {
      void cycleDetailsQuery.refetch();
    },
    deleteEventTimeBlockPending: mutationHandlers.deleteEventTimeBlockPending,
    handleSelectCycle,
    handleClearSelectedCycle: () => setSelectedCycleId(null),
    handleDeleteEventTimeBlock: mutationHandlers.handleDeleteEventTimeBlock,
  };
}
