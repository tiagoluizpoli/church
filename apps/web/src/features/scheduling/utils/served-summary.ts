import type { ServedSummaryInput } from '@/features/scheduling/utils/served-summary.types';
import { dayOf } from '@/shared/utils/church-time';

/**
 * What the Horários header counts: the church days with a block the Ministry
 * serves, those blocks out of every block it could serve, and their Shifts.
 * Cancelled blocks are out of every count.
 */
export function servedSummary({ events, timeZone }: ServedSummaryInput) {
  const blocks = events
    .flatMap((event) => event.eventTimeBlocks)
    .filter((block) => !block.cancelled);
  const served = blocks.filter((block) => block.included);
  return {
    days: new Set(
      served.map((block) =>
        dayOf({ value: block.eventTimeBlock.startTime, timeZone }),
      ),
    ).size,
    servedBlocks: served.length,
    blocks: blocks.length,
    shifts: served.reduce((total, block) => total + block.shifts.length, 0),
  };
}
