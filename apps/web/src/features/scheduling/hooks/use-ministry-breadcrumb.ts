import { useLocation, useParams } from '@tanstack/react-router';
import type { SchedulingBreadcrumbInput } from '@/features/scheduling/hooks/scheduling-breadcrumb.types';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import { useMinistryList } from '@/shared/queries/ministry-queries';

/**
 * Resolves the breadcrumb label for the ministry-id route segment (e.g.
 * `/app/schedules/$ministryId/...`), mirroring
 * `useCycleBreadcrumb`'s pattern for `$cycleId`.
 */
export function useMinistryBreadcrumb({
  schedulingReads = true,
}: SchedulingBreadcrumbInput = {}): BreadcrumbSegmentOverride | null {
  const { ministryId, cycleId, timeSlotId } = useParams({ strict: false });
  const ministriesQuery = useMinistryList({
    enabled: ministryId !== undefined && cycleId === undefined,
  });

  // The Volunteer full schedule shares these params; the leader read would 403 there.
  const onSchedulePage = useLocation().pathname.startsWith('/app/schedules/');
  const schedules = useSchedule({
    ministryId,
    cycleId,
    enabled: schedulingReads && onSchedulePage && timeSlotId === undefined,
  });
  if (cycleId !== undefined) {
    const schedule = schedules.data;
    return ministryId && schedule
      ? { segment: ministryId, label: schedule.ministry.name }
      : null;
  }
  if (ministryId === undefined || !ministriesQuery.data) {
    return null;
  }

  const ministry = ministriesQuery.data.ministries.find(
    (candidate) => candidate.id === ministryId,
  );

  if (!ministry) {
    return null;
  }

  return { segment: ministryId, label: ministry.name };
}
