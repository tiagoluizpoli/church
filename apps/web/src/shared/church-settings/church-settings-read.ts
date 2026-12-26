import { useQuery } from '@tanstack/react-query';
import type { ChurchKeyInput } from '@/shared/church-settings/church-settings-read.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { churchSettingsApi } from '@/utils/api-instances';

export function churchSettingsQueryKey({ churchId }: ChurchKeyInput) {
  return ['church-settings', churchId] as const;
}

export function useChurchSettings() {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: churchSettingsQueryKey({ churchId }),
    queryFn: () => churchSettingsApi.getChurchSettings(),
    meta: { showsOwnError: true },
  });
}
