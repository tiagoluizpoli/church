import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import type {
  CancelTurnOffInput,
  CancelTurnOffOutcome,
  UseNextBillInput,
} from '@/features/core/church-settings/church-modules-queries.types';
import { ACTIVE_CHURCH_OPTIONS_KEY } from '@/features/core/church-settings/church-settings-queries';
import type {
  GetChurchModules200,
  UpdateChurchModulesBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import {
  CALLER_CAPABILITIES_QUERY_KEY,
  useCallerCapabilities,
} from '@/shared/hooks/use-caller-capabilities';
import { requestErrorCode } from '@/shared/utils/request-error-message';
import { churchSettingsApi } from '@/utils/api-instances';

const WAITING_CHECK_INTERVAL_MS = 60_000;
/** Every next-Bill preview, whatever changes it was asked with. */
const NEXT_BILL_KEY = ['next-bill'] as const;
const NOT_PENDING = 'MODULE_TURN_OFF_NOT_PENDING';

function useChurchModulesKey() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return ['church-modules', churchId] as const;
}

/** The Church's Modules as stored, checked again every minute while a turn-off waits. */
export function useChurchModules() {
  const queryKey = useChurchModulesKey();
  return useQuery({
    queryKey,
    queryFn: () => churchSettingsApi.getChurchModules(),
    meta: { showsOwnError: true },
    refetchInterval: ({ state }) =>
      state.data?.modules.some(({ turningOff }) => turningOff)
        ? WAITING_CHECK_INTERVAL_MS
        : false,
  });
}

/**
 * The next Bill as the Modules stand or as `changes` would leave them; the
 * previous answer stays on screen while the next one is asked.
 */
export function useNextBill({ changes, enabled }: UseNextBillInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: [...NEXT_BILL_KEY, churchId, changes],
    queryFn: () => churchSettingsApi.previewNextBill({ changes }),
    meta: { showsOwnError: true },
    enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * The person's own menu and pages follow the Modules shown here: when the two
 * disagree, however the change came about, their access is read again.
 */
export function useAccessFollowsModules(
  modules: GetChurchModules200['modules'] | undefined,
): void {
  const queryClient = useQueryClient();
  const { modulesOn } = useCallerCapabilities();
  const isBehind =
    modulesOn !== undefined &&
    modules?.some(({ module, isOn }) => modulesOn.includes(module) !== isOn);
  useEffect(() => {
    if (!isBehind) return;
    void queryClient.invalidateQueries({
      queryKey: CALLER_CAPABILITIES_QUERY_KEY,
    });
    void queryClient.invalidateQueries({ queryKey: ACTIVE_CHURCH_OPTIONS_KEY });
  }, [isBehind, queryClient]);
}

/** Confirms every change together; the server's answer replaces the stored state. */
export function useSaveChurchModules() {
  const queryKey = useChurchModulesKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateChurchModulesBody) =>
      churchSettingsApi.updateChurchModules(body),
    onSuccess: async (answer) => {
      // A check that left before the save would bring the old state back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<GetChurchModules200>(queryKey, answer);
      void queryClient.invalidateQueries({ queryKey: NEXT_BILL_KEY });
    },
    // The save may have arrived all the same, or the person may have lost the access.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({
        queryKey: CALLER_CAPABILITIES_QUERY_KEY,
      });
    },
  });
}

/**
 * Cancels a waiting turn-off, then reads how the Module is now. One with
 * nothing to cancel isn't a failure: it applied, or another Admin cancelled it.
 */
export function useCancelModuleTurnOff() {
  const queryKey = useChurchModulesKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      module,
    }: CancelTurnOffInput): Promise<CancelTurnOffOutcome> => {
      try {
        await churchSettingsApi.cancelModuleTurnOff(module);
      } catch (error) {
        if (requestErrorCode({ error }) !== NOT_PENDING) throw error;
        await queryClient.refetchQueries({ queryKey }, { throwOnError: true });
        const found = queryClient.getQueryData<GetChurchModules200>(queryKey);
        const state = found?.modules.find((item) => item.module === module);
        return { isOn: state?.isOn ?? false };
      }
      // A check that left before the cancel would bring the wait back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<GetChurchModules200>(
        queryKey,
        (current) =>
          current && {
            ...current,
            modules: current.modules.map((item) =>
              item.module === module ? { ...item, turningOff: null } : item,
            ),
          },
      );
      return { isOn: true };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: NEXT_BILL_KEY });
    },
  });
}
