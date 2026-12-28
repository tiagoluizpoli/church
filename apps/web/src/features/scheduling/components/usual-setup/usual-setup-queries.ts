import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type {
  UseUsualSetupBlockBreadcrumbInput,
  UseUsualSetupInput,
  UsualSetupScopeInput,
} from '@/features/scheduling/components/usual-setup/usual-setup-queries.types';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { adminApi } from '@/utils/api-instances';

/** Root of every Usual setup read, refreshed when an EventTemplate's blocks change. */
export const USUAL_SETUP_QUERY_KEY = ['usual-setup'] as const;

export function usualSetupQueryKey({
  churchId,
  ministryId,
}: UsualSetupScopeInput) {
  return [...USUAL_SETUP_QUERY_KEY, churchId, ministryId] as const;
}

/** Every current Time block with the Ministry's saved entry; refetched on focus. */
export function useUsualSetup({ ministryId }: UseUsualSetupInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: usualSetupQueryKey({ churchId, ministryId }),
    queryFn: () => adminApi.listUsualSetup(ministryId),
  });
}

/** Labels `/app/ministries/$ministryId/settings/scheduling/$blockId` with its template and block. */
export function useUsualSetupBlockBreadcrumb({
  churchId,
  schedulingReads = true,
}: UseUsualSetupBlockBreadcrumbInput): BreadcrumbSegmentOverride | null {
  const { ministryId, blockId } = useParams({ strict: false });
  const setup = useQuery({
    queryKey: usualSetupQueryKey({ churchId, ministryId: ministryId ?? '' }),
    queryFn: () => adminApi.listUsualSetup(ministryId ?? ''),
    enabled:
      schedulingReads && ministryId !== undefined && blockId !== undefined,
  });
  const block = setup.data?.blocks.find(
    (candidate) => candidate.sourceTemplateTimeBlockId === blockId,
  );
  if (!blockId || !block) return null;
  return { segment: blockId, label: `${block.templateName} · ${block.label}` };
}
