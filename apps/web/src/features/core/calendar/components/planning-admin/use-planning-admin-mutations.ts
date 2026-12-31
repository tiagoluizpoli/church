import { m } from '@church/i18n/messages';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getSelectedCycleIdOrThrow } from './planning-admin.utils';
import type {
  CreatePlanningMutationInput,
  DeleteEventTimeBlockInput,
  UsePlanningAdminMutationsProps,
  UsePlanningAdminMutationsResult,
} from './use-planning-admin-mutations.types';
import { toastRequestError } from '@/shared/utils/toast-request-error';
import { adminApi } from '@/utils/api-instances';

export type {
  DeleteEventTimeBlockInput,
  UsePlanningAdminMutationsProps,
  UsePlanningAdminMutationsResult,
} from './use-planning-admin-mutations.types';

function usePlanningMutation<TVariables, TResult>({
  mutationFn,
  invalidateQueryKeys,
  successMessage,
  onSuccess,
  onError,
  queryClient,
}: CreatePlanningMutationInput<TVariables, TResult>) {
  return useMutation({
    mutationFn,
    onSuccess: async (data) => {
      if (invalidateQueryKeys) {
        const keys =
          typeof invalidateQueryKeys === 'function'
            ? invalidateQueryKeys(data)
            : invalidateQueryKeys;
        await Promise.all(
          keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        );
      }
      if (onSuccess) {
        await onSuccess(data);
      }
      if (successMessage) {
        const message =
          typeof successMessage === 'function'
            ? successMessage(data)
            : successMessage;
        toast.success(message);
      }
    },
    onError: async (error) => {
      if (onError) {
        onError(error as Error);
      } else {
        toastRequestError({ error });
      }
      // A refusal means the Cycle changed elsewhere: reread it too.
      if (Array.isArray(invalidateQueryKeys)) {
        await Promise.all(
          invalidateQueryKeys.map((queryKey) =>
            queryClient.invalidateQueries({ queryKey }),
          ),
        );
      }
    },
  });
}

export function usePlanningAdminMutations({
  queryClient,
  selectedCycleId,
}: UsePlanningAdminMutationsProps): UsePlanningAdminMutationsResult {
  const deleteEventTimeBlock = usePlanningMutation({
    mutationFn: ({ eventId, eventTimeBlockId }: DeleteEventTimeBlockInput) =>
      adminApi.deletePlanningEventTimeBlock(
        getSelectedCycleIdOrThrow({ selectedCycleId }),
        eventId,
        eventTimeBlockId,
      ),
    invalidateQueryKeys: [['cycle-details', selectedCycleId]],
    successMessage: m.event_time_block_deleted_toast(),
    queryClient,
  });

  function handleDeleteEventTimeBlock(input: DeleteEventTimeBlockInput) {
    deleteEventTimeBlock.mutate(input);
  }

  return {
    deleteEventTimeBlockPending: deleteEventTimeBlock.isPending,
    handleDeleteEventTimeBlock,
  };
}
