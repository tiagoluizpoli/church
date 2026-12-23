import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  NextBillQueryInput,
  ProRatedAmounts,
  UseNextBillInput,
} from '@/features/billing/billing-queries.types';
import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { billingApi, churchSettingsApi } from '@/utils/api-instances';

export const BILLING_PROFILE_KEY = ['billing-profile'] as const;
/** Every next-Bill preview, whatever changes it was asked with. */
export const NEXT_BILL_KEY = ['next-bill'] as const;

/** The one next-Bill preview read, for Módulos and Faturamento alike. */
function nextBillQuery({ churchId, changes }: NextBillQueryInput) {
  return {
    queryKey: [...NEXT_BILL_KEY, churchId, changes],
    queryFn: () => churchSettingsApi.previewNextBill({ changes }),
    meta: { showsOwnError: true },
  };
}

/** The Active Church's Billing Profile, or its prefill marked not saved. */
export function useBillingProfile() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: [...BILLING_PROFILE_KEY, churchId],
    queryFn: () => billingApi.getBillingProfile(),
    meta: { showsOwnError: true },
  });
}

/** This month's member count and Member Range, from the next Bill as the Modules stand. */
export function useMemberRange() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    ...nextBillQuery({ churchId, changes: [] }),
    select: ({ memberCount, memberRange }) => ({ memberCount, memberRange }),
  });
}

/**
 * The next Bill as the Modules stand or as `changes` would leave them; the
 * previous answer stays on screen while the next one is asked.
 */
export function useNextBill({ changes, enabled }: UseNextBillInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    ...nextBillQuery({ churchId, changes }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** This month's pro-rated amount of each Module that `changes` turn on. */
export function useProRatedAmounts({
  changes,
  enabled,
}: UseNextBillInput): ProRatedAmounts {
  const drafted = useNextBill({
    changes,
    enabled: enabled && changes.length > 0,
  });
  // Only an answer for these very changes: never the one left from before.
  const proRated: ProRatedAmounts = {};
  if (enabled && drafted.data && !drafted.isPlaceholderData) {
    for (const line of drafted.data.lines) {
      if (line.kind === 'pro-rated') {
        proRated[line.module] = line.amountCentavos;
      }
    }
  }
  return proRated;
}

/** Saves the whole Billing Profile; the answer is the profile as now read. */
export function useSaveBillingProfile() {
  const queryClient = useQueryClient();
  const churchId = useCallerCapabilitiesScope()?.churchId;
  const queryKey = [...BILLING_PROFILE_KEY, churchId];
  return useMutation({
    mutationFn: (body: SaveBillingProfileBody) =>
      billingApi.saveBillingProfile(body),
    onSuccess: (answer) => {
      queryClient.setQueryData<GetBillingProfile200>(queryKey, answer);
    },
  });
}
