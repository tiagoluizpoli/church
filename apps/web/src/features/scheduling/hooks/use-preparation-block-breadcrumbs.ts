import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import type { SchedulingBreadcrumbInput } from '@/features/scheduling/hooks/scheduling-breadcrumb.types';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';
import { adminApi } from '@/utils/api-instances';

/** Direct-id preparation uses only the caller-scoped Schedule and prepare reads. */
export function usePreparationBlockBreadcrumbs({
  schedulingReads = true,
}: SchedulingBreadcrumbInput = {}): BreadcrumbSegmentOverride[] {
  const { ministryId, cycleId, timeSlotId } = useParams({ strict: false });
  const { churchTimezone } = useTimezone();
  const onBlockPage =
    ministryId !== undefined &&
    cycleId !== undefined &&
    timeSlotId !== undefined;
  const enabled = schedulingReads && onBlockPage;
  const schedules = useSchedule({ ministryId, cycleId, enabled });
  const participation = useQuery({
    queryKey: ['prepare-cycle-participation', ministryId, cycleId],
    queryFn: () =>
      adminApi.getCycleParticipation(cycleId ?? '', {
        ministryId: ministryId ?? '',
      }),
    enabled,
  });
  if (!onBlockPage) return [];
  // "slots" has no page of its own: hide it even while the block loads, fails or is unknown.
  const hiddenSlots = { segment: 'slots', label: null };
  if (schedules.isError || participation.isError) return [hiddenSlots];
  const schedule = schedules.data;
  const block = participation.data?.events
    .flatMap((event) => event.eventTimeBlocks)
    .find((candidate) => candidate.eventTimeBlock.id === timeSlotId);
  if (!schedule || !block) return [hiddenSlots];
  const { startTime, endTime } = block.eventTimeBlock;
  const label = formatInstantRangeOf({
    start: startTime,
    end: endTime,
    timeZone: churchTimezone,
  });
  return [
    { segment: ministryId, label: schedule.ministry.name },
    { segment: cycleId, label: schedule.cycle.name },
    hiddenSlots,
    { segment: timeSlotId, label },
  ];
}
