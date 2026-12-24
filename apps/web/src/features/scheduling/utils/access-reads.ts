import type { QueryKey } from '@tanstack/react-query';
import { USUAL_SETUP_QUERY_KEY } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { CYCLE_BUILDER_QUERY_KEY } from '@/features/scheduling/hooks/use-cycle-builder';
import { SCHEDULES_QUERY_KEY } from '@/features/scheduling/hooks/use-schedule';
import { HOME_QUERY_KEY } from '@/shared/utils/home-query-keys';

/**
 * The root of every Scheduling read, since each one shows what the person may
 * see. A read missing here, or a root nothing reads, fails its unit test.
 */
export const schedulingAccessReads: readonly QueryKey[] = [
  HOME_QUERY_KEY,
  ['my-schedule'],
  ['assignment-detail'],
  ['my-ministry-schedule'],
  ['availability-checks'],
  ['availability-check'],
  ['availability-status'],
  SCHEDULES_QUERY_KEY,
  ['prepare-cycle-participation'],
  ['prepare-ask-preview'],
  CYCLE_BUILDER_QUERY_KEY,
  ['cycle-audit'],
  ['ministry-swap-requests'],
  ['ministry-swap-request'],
  USUAL_SETUP_QUERY_KEY,
  ['schedule-export-data'],
  ['schedule-export-preview'],
  ['schedule-export-files'],
  ['schedule-export-workbook'],
];
