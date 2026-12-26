import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import { adminApi } from '@/utils/api-instances';

/** Labels the cycle-id segment of a planning page from the admin Cycle detail. */
export function useCycleBreadcrumb(): BreadcrumbSegmentOverride | null {
  const { cycleId, ministryId } = useParams({ strict: false });
  const onPlanningPage = cycleId !== undefined && ministryId === undefined;
  const cycleDetailsQuery = useQuery({
    queryKey: ['cycle-details', cycleId],
    queryFn: () => adminApi.getCycle(cycleId ?? ''),
    enabled: onPlanningPage,
    meta: { showsOwnError: true },
  });
  const cycleName = cycleDetailsQuery.data?.cycle.name;

  if (!onPlanningPage || !cycleName) {
    return null;
  }

  return { segment: cycleId, label: cycleName };
}
