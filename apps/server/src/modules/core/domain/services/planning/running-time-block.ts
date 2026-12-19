import { addMinutes, compareInstants } from '@lunalabs/time';
import type {
  IsTimeBlockRunningInput,
  WorkingMinutes,
} from './running-time-block.types';

/** The widest Prep and the widest Wrap-up among these; 0 with none. */
export function widestMinutes(all: Iterable<WorkingMinutes>): WorkingMinutes {
  const widest = { prepMinutes: 0, wrapUpMinutes: 0 };
  for (const { prepMinutes, wrapUpMinutes } of all) {
    widest.prepMinutes = Math.max(widest.prepMinutes, prepMinutes);
    widest.wrapUpMinutes = Math.max(widest.wrapUpMinutes, wrapUpMinutes);
  }
  return widest;
}

/**
 * A block runs from the earliest Prep time to the latest Wrap-up time of the
 * Ministries serving it, or from its own start to its own end when none does.
 * It runs at its first moment and no longer at its last.
 */
export function isTimeBlockRunning({
  block: { startTime, endTime, ministryIds },
  minutesOf,
  at,
}: IsTimeBlockRunningInput): boolean {
  const serving = ministryIds.flatMap((id) => minutesOf.get(id) ?? []);
  const { prepMinutes, wrapUpMinutes } = widestMinutes(serving);
  const opensAt = addMinutes({ instant: startTime, minutes: -prepMinutes });
  const closesAt = addMinutes({ instant: endTime, minutes: wrapUpMinutes });
  return (
    compareInstants({ left: opensAt, right: at }) <= 0 &&
    compareInstants({ left: closesAt, right: at }) > 0
  );
}
