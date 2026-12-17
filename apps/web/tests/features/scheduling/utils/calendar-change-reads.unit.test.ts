import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { schedulingCalendarChangeReads } from '@/features/scheduling/utils/calendar-change-reads';
import type { CalendarChangeReads } from '@/shared/components/calendar-change-reads.types';

const CACHED_READS = [
  'assignment-detail',
  'availability-check',
  'availability-checks',
  'cycle-builder',
  'my-ministry-schedule',
  'my-schedule',
  'prepare-ask-preview',
  'prepare-cycle-participation',
  'prepare-role-catalog',
  'prepare-schedules',
  'usual-setup',
  'volunteer-dashboard',
];

const PREPARE_READS = [
  'prepare-ask-preview',
  'prepare-cycle-participation',
  'prepare-role-catalog',
  'prepare-schedules',
];

async function readsRefreshedBy(moment: keyof CalendarChangeReads) {
  const queryClient = new QueryClient();
  for (const root of CACHED_READS) queryClient.setQueryData([root, 'id'], {});
  for (const filters of schedulingCalendarChangeReads[moment]) {
    await queryClient.invalidateQueries(filters);
  }
  return CACHED_READS.filter(
    (root) => queryClient.getQueryState([root, 'id'])?.isInvalidated,
  );
}

describe('schedulingCalendarChangeReads', () => {
  it.each<[keyof CalendarChangeReads, string[]]>([
    ['cycleOpened', PREPARE_READS],
    ['openEventChanged', ['cycle-builder', ...PREPARE_READS]],
    [
      'openEventCancelled',
      CACHED_READS.filter((root) => root !== 'usual-setup'),
    ],
    ['templateChanged', ['usual-setup']],
  ])('%s refreshes only the reads that moment changes', async (moment, roots) => {
    await expect(readsRefreshedBy(moment)).resolves.toEqual(roots);
  });
});
