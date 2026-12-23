import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { billingApi, churchSettingsApi } from '@/utils/api-instances';

export const BILLING_PROFILE_KEY = ['billing-profile'] as const;
/** Módulos reads the same preview, with the same key, as it stands. */
export const NEXT_BILL_KEY = ['next-bill'] as const;
const AS_THEY_STAND: [] = [];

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
    queryKey: [...NEXT_BILL_KEY, churchId, AS_THEY_STAND],
    queryFn: () => churchSettingsApi.previewNextBill({ changes: [] }),
    meta: { showsOwnError: true },
    select: ({ memberCount, memberRange }) => ({ memberCount, memberRange }),
  });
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
