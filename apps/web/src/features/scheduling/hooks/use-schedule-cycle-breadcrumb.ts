import { useLocation, useParams } from '@tanstack/react-router';
import type { SchedulingBreadcrumbInput } from '@/features/scheduling/hooks/scheduling-breadcrumb.types';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';

/**
 * Labels the cycle-id segment of a Schedule page from the Ministry-scoped
 * summary available to leaders; planning pages use `useCycleBreadcrumb`.
 */
export function useScheduleCycleBreadcrumb({
  schedulingReads = true,
}: SchedulingBreadcrumbInput = {}): BreadcrumbSegmentOverride | null {
  const { cycleId, ministryId, timeSlotId } = useParams({ strict: false });
  // The Volunteer full schedule shares these params; the leader read would 403 there.
  const onSchedulePage = useLocation().pathname.startsWith('/app/schedules/');
  const schedule = useSchedule({
    ministryId,
    cycleId,
    enabled: schedulingReads && onSchedulePage && timeSlotId === undefined,
  });
  const cycleName = schedule.data?.cycle.name;

  if (cycleId === undefined || ministryId === undefined || !cycleName) {
    return null;
  }

  return { segment: cycleId, label: cycleName };
}
