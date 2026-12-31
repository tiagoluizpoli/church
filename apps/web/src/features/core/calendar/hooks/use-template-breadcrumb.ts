import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { templateDetailQueryKey } from '@/features/core/calendar/components/planning-admin/template-query-keys';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import { adminApi } from '@/utils/api-instances';

/** Labels the `/app/event-templates/$templateId` segment with the saved template name. */
export function useTemplateBreadcrumb(): BreadcrumbSegmentOverride | null {
  const { templateId } = useParams({ strict: false });
  const templateQuery = useQuery({
    queryKey: templateDetailQueryKey({ templateId: templateId ?? '' }),
    queryFn: () => adminApi.getEventTemplate(templateId ?? ''),
    enabled: templateId !== undefined,
  });

  if (templateId === undefined || !templateQuery.data) {
    return null;
  }

  return { segment: templateId, label: templateQuery.data.name };
}
