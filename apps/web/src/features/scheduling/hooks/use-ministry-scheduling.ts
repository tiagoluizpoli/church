import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  SaveServingInput,
  UseMinistrySchedulingInput,
} from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';
import { adminApi } from '@/utils/api-instances';

function useMinistrySchedulingKey({ ministryId }: UseMinistrySchedulingInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return [...MINISTRIES_QUERY_KEY, churchId, 'scheduling', ministryId] as const;
}

/** Whether the Ministry serves Scheduling, is Stopping or stopped. */
export function useMinistryScheduling({
  ministryId,
}: UseMinistrySchedulingInput) {
  return useQuery({
    queryKey: useMinistrySchedulingKey({ ministryId }),
    queryFn: () => adminApi.getMinistryScheduling(ministryId),
    // The Módulos card says so; the tabs stay as they are.
    meta: { showsOwnError: true },
  });
}

/** Asks for a stop, or serves again (also cancels a stop); the answer is the new state. */
export function useSaveMinistryServing({
  ministryId,
}: UseMinistrySchedulingInput) {
  const queryClient = useQueryClient();
  const queryKey = useMinistrySchedulingKey({ ministryId });
  return useMutation({
    mutationFn: ({ serving }: SaveServingInput) =>
      adminApi.updateMinistryScheduling(ministryId, { serving }),
    onSuccess: (answer) => {
      queryClient.setQueryData(queryKey, answer);
      // The Ministries list's "needs review" follows it.
      void queryClient.invalidateQueries({ queryKey: MINISTRIES_QUERY_KEY });
    },
  });
}
