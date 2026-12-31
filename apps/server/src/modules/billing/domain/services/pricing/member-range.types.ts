/** One Member Range: the members it holds, `upTo` null for the last one. */
export interface MemberRange {
  /** Its place, from 1 (the smallest): how the Price Table names it. */
  position: number;
  from: number;
  upTo: number | null;
}

export interface MemberRangeOfInput {
  /** The Church's member count. */
  count: number;
}
