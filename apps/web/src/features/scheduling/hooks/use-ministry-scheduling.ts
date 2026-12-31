import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  SaveMinutesInput,
  SaveServingInput,
  UseMinistrySchedulingInput,
} from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useModuleOff } from '@/shared/hooks/use-module-off';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';
import { homeSectionQueryPrefix } from '@/shared/utils/home-query-keys';
import { adminApi } from '@/utils/api-instances';

function useMinistrySchedulingKey({ ministryId }: UseMinistrySchedulingInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return [...MINISTRIES_QUERY_KEY, churchId, 'scheduling', ministryId] as const;
}

/** Whether the Ministry serves Scheduling, is Stopping or stopped; asks nothing while the Church has the Module off. */
export function useMinistryScheduling({
  ministryId,
}: UseMinistrySchedulingInput) {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  return useQuery({
    enabled: !schedulingOff,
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
    },
    // Read again either way: an answer can land after a newer save, or be lost.
    // The Ministries list's "needs review" follows it too.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: MINISTRIES_QUERY_KEY }),
  });
}

/** Every read that shows an arrival time, which follows Prep time. */
const ARRIVAL_READ_KEYS = [
  ['my-schedule'],
  ['assignment-detail'],
  homeSectionQueryPrefix({ section: 'serving' }),
] as const;

/**
 * Saves the minutes given, and only those. Its answer is never written over
 * the read, which could put back a state a newer switch changed: the read is
 * fetched again, and the save settles once it has landed.
 */
export function useSaveMinistryMinutes({
  ministryId,
}: UseMinistrySchedulingInput) {
  const queryClient = useQueryClient();
  const queryKey = useMinistrySchedulingKey({ ministryId });
  return useMutation({
    mutationFn: (minutes: SaveMinutesInput) =>
      adminApi.updateMinistryScheduling(ministryId, minutes),
    onSuccess: () => {
      for (const arrivalKey of ARRIVAL_READ_KEYS)
        void queryClient.invalidateQueries({ queryKey: arrivalKey });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
