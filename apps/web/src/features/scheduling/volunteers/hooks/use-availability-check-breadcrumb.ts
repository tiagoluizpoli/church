import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type { GetAvailabilityCheck200 } from '@/infrastructure/api/churchAPI.schemas';
import { volunteerApi } from '@/utils/api-instances';

interface AvailabilityCheckBreadcrumb {
  segment: string;
  label: string | null;
}

/** Observe the page's authorized read; never fetch a check just to name a crumb. */
export function useAvailabilityCheckBreadcrumb(): AvailabilityCheckBreadcrumb | null {
  const { checkId } = useParams({ strict: false });
  const query = useQuery<GetAvailabilityCheck200>({
    queryKey: ['availability-check', checkId],
    // Same fn as the page, disabled: a skipToken here would replace the page's
    // fn on the shared query and make its refetch fail.
    queryFn: () => volunteerApi.getAvailabilityCheck(checkId as string),
    meta: { showsOwnError: true },
    enabled: false,
  });
  if (!checkId) return null;
  const check = query.isError ? undefined : query.data;
  return {
    segment: checkId,
    label: check ? `${check.ministryName} · ${check.cycleName}` : null,
  };
}
