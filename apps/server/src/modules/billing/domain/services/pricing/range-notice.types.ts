import type { MemberRange } from './member-range.types';

export interface ApproachingRangeNotice {
  kind: 'approaching';
  /** `approaching:<range>`, the Range whose upper boundary is near. */
  key: string;
  /** The Range the count would move into. */
  nextRange: MemberRange;
}

export interface CrossedRangeNotice {
  kind: 'crossed';
  /** `crossed:<range>`, the Range the count moved into. */
  key: string;
  memberRange: MemberRange;
  /** Last month's Range. */
  previousRange: MemberRange;
}

/** A Member Range notice due, with the key it is recorded under on the count row. */
export type RangeNotice = ApproachingRangeNotice | CrossedRangeNotice;

export interface DueRangeNoticesInput {
  /** This month's highest count so far. */
  highest: number;
  /** Last month's highest count; null in the Church's first counted month. */
  lastMonthHighest: number | null;
  /** The keys already recorded this month. */
  sent: readonly string[];
  /** `billing.rangeApproachingRatio`: the share of the upper boundary that warns. */
  approachingRatio: number;
}
