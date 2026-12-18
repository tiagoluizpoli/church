import { addMinutes, compareInstants } from '@lunalabs/time';
import type {
  FindWrapUpWindowsInput,
  StartsInWindowInput,
  WrapUpShift,
  WrapUpWindow,
} from './wrap-up-windows.types';

/**
 * The most a Ministry's Wrap-up time can be, as its setting allows: how far
 * from a Shift a reader looks for Assignments whose windows may touch it.
 */
export const MAX_WRAP_UP_MINUTES = 240;

/**
 * Wrap-up warning (#1546): someone on a Ministry's last Shift in a block is
 * still busy until its end E plus the Ministry's Wrap-up time W. A manual
 * assign is warned, never refused, when either side starts inside the other's
 * window [E, E + W). Every hard rule keeps the real end E.
 */
export function findWrapUpWindows({
  target,
  bookings,
}: FindWrapUpWindowsInput): WrapUpWindow[] {
  const owners = [
    ...(bookings.some((other) => startsInWindow({ owner: target, other }))
      ? [target]
      : []),
    ...bookings.filter((owner) => startsInWindow({ owner, other: target })),
  ];
  const windows = new Map<string, WrapUpWindow>();
  for (const owner of owners) {
    const window = {
      ministryName: owner.ministryName,
      until: windowEnd(owner),
    };
    windows.set(`${owner.ministryId}|${window.until}`, window);
  }
  return [...windows.values()].sort(
    (left, right) =>
      compareInstants({ left: left.until, right: right.until }) ||
      left.ministryName.localeCompare(right.ministryName),
  );
}

function windowEnd({ shift, wrapUpMinutes }: WrapUpShift) {
  return addMinutes({ instant: shift.endTime, minutes: wrapUpMinutes });
}

/** Whether `other` starts inside `owner`'s window; a Ministry is never in its own. */
function startsInWindow({ owner, other }: StartsInWindowInput): boolean {
  if (!owner.lastInBlock || owner.wrapUpMinutes <= 0) return false;
  if (owner.ministryId === other.ministryId) return false;
  const start = other.shift.startTime;
  return (
    compareInstants({ left: start, right: owner.shift.endTime }) >= 0 &&
    compareInstants({ left: start, right: windowEnd(owner) }) < 0
  );
}
