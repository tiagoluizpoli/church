import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { assignmentDayLabel } from '../lib/assignment-day-label';
import { fetchAssignmentDetail } from '../lib/assignment-detail-read';
import type { CachedAssignmentDetail } from '../lib/my-schedule-schemas.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useTimezone } from '@/shared/hooks/use-timezone';

interface AssignmentBreadcrumb {
  segment: string;
  label: string | null;
}

/** Observe the page's authorized read; never fetch an assignment just to name a crumb. */
export function useAssignmentBreadcrumb(): AssignmentBreadcrumb | null {
  const { assignmentId } = useParams({ strict: false });
  const { churchTimezone } = useTimezone();
  const { churchId = null, userId = null } = useCallerCapabilitiesScope() ?? {};
  const query = useQuery<CachedAssignmentDetail>({
    queryKey: ['assignment-detail', assignmentId],
    // Same fn as the page, disabled: a skipToken here would replace the page's
    // fn on the shared query and make its invalidation refetch fail.
    queryFn: () =>
      fetchAssignmentDetail({
        assignmentId: assignmentId as string,
        scope: churchId && userId ? { userId, churchId } : null,
      }),
    enabled: false,
  });
  if (!assignmentId) return null;
  const detail = query.isError ? undefined : query.data;
  return {
    segment: assignmentId,
    // The Sector is where the Volunteer serves; the Ministry can hold several.
    label: detail
      ? `${assignmentDayLabel({ startTime: detail.startTime, timeZone: churchTimezone })} · ${detail.sectorName}`
      : null,
  };
}
