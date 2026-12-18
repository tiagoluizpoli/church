import { addMinutes, type Instant } from '@lunalabs/time';
import type { ArrivalShift } from './arrival-time.types';

/**
 * Arrival time (#1546): the team that sets up arrives Prep time before the
 * Ministry's first Shift in a block. Set only on that Shift (every Shift that
 * ties for the earliest start), and only when Prep time is above 0. Worked
 * out when read, so it follows a Prep change at once.
 */
export function arrivalTime({
  shift,
  prepMinutes,
  firstInBlock,
}: ArrivalShift): Instant | null {
  if (!firstInBlock || prepMinutes <= 0) return null;
  return addMinutes({ instant: shift.startTime, minutes: -prepMinutes });
}
