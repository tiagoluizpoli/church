import type { InvalidateQueryFilters } from '@tanstack/react-query';
import { USUAL_SETUP_QUERY_KEY } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { CYCLE_BUILDER_QUERY_KEY } from '@/features/scheduling/hooks/use-cycle-builder';
import type { CalendarChangeReads } from '@/shared/components/calendar-change-reads.types';

/** Every Ministry's Schedules and what Prepare shows of them. */
const PREPARE_READS: InvalidateQueryFilters = {
  predicate: ({ queryKey: [key] }) =>
    typeof key === 'string' && key.startsWith('prepare-'),
};

const OPEN_EVENT_READS: readonly InvalidateQueryFilters[] = [
  { queryKey: CYCLE_BUILDER_QUERY_KEY },
  PREPARE_READS,
];

/** Scheduling and availability reads that follow a calendar change. */
export const schedulingCalendarChangeReads: CalendarChangeReads = {
  cycleOpened: [PREPARE_READS],
  openEventChanged: OPEN_EVENT_READS,
  openEventCancelled: [
    ...OPEN_EVENT_READS,
    { queryKey: ['my-schedule'] },
    { queryKey: ['my-ministry-schedule'] },
    { queryKey: ['volunteer-dashboard'] },
    { queryKey: ['assignment-detail'] },
    { queryKey: ['availability-checks'] },
    { queryKey: ['availability-check'] },
  ],
  templateChanged: [{ queryKey: USUAL_SETUP_QUERY_KEY }],
};
