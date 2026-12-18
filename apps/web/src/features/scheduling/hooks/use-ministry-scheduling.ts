import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  SaveMinutesInput,
  SaveServingInput,
  UseMinistrySchedulingInput,
} from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';
import { homeSectionQueryPrefix } from '@/shared/utils/home-query-keys';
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

/** Every read that shows an arrival time, which follows Prep time. */
const ARRIVAL_READ_KEYS = [
  ['my-schedule'],
  ['assignment-detail'],
  homeSectionQueryPrefix({ section: 'serving' }),
] as const;

/** Saves Prep and Wrap-up time; the answer is the new state, and arrivals are read again. */
export function useSaveMinistryMinutes({
  ministryId,
}: UseMinistrySchedulingInput) {
  const queryClient = useQueryClient();
  const queryKey = useMinistrySchedulingKey({ ministryId });
  return useMutation({
    mutationFn: ({ prepMinutes, wrapUpMinutes }: SaveMinutesInput) =>
      adminApi.updateMinistryScheduling(ministryId, {
        prepMinutes,
        wrapUpMinutes,
      }),
    onSuccess: (answer) => {
      queryClient.setQueryData(queryKey, answer);
      for (const arrivalKey of ARRIVAL_READ_KEYS)
        void queryClient.invalidateQueries({ queryKey: arrivalKey });
    },
  });
}
