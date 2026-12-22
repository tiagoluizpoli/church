import { MEMBER_RANGES, memberRangeOf } from './member-range';
import type { DueRangeNoticesInput, RangeNotice } from './range-notice.types';

/**
 * The Member Range notices due after a count (spec #1550, section 6; #1495
 * point 8). "Approaching" goes once the highest reaches the ratio of its
 * Range's upper boundary; "crossed" once it is in a higher Range than last
 * month's, never in a Church's first month. Each goes at most once per Range
 * per month, and a drop below last month's highest sends nothing.
 */
export function dueRangeNotices({
  highest,
  lastMonthHighest,
  sent,
  approachingRatio,
}: DueRangeNoticesInput): RangeNotice[] {
  if (lastMonthHighest !== null && highest < lastMonthHighest) return [];
  const memberRange = memberRangeOf({ count: highest });
  const notices: RangeNotice[] = [];
  if (lastMonthHighest !== null) {
    const previousRange = memberRangeOf({ count: lastMonthHighest });
    const key = `crossed:${memberRange.position}`;
    if (memberRange.position > previousRange.position && !sent.includes(key)) {
      notices.push({ kind: 'crossed', key, memberRange, previousRange });
    }
  }
  const { upTo, position } = memberRange;
  // Positions start at 1, so the next Range sits at this one's position.
  const nextRange = MEMBER_RANGES[position];
  const key = `approaching:${position}`;
  if (
    upTo !== null &&
    nextRange &&
    highest >= approachingRatio * upTo &&
    !sent.includes(key)
  ) {
    notices.push({ kind: 'approaching', key, nextRange });
  }
  return notices;
}
