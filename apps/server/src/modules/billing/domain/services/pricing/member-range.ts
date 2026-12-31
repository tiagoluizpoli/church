import type { MemberRange, MemberRangeOfInput } from './member-range.types';

/**
 * The six Member Ranges' upper boundaries, the one place they live (spec
 * #1550, section 2): up to 150, 151–500, 501–1,000, 1,001–2,000, 2,001–5,000,
 * and over 5,000.
 */
const UPPER_BOUNDARIES = [150, 500, 1000, 2000, 5000] as const;

/** Every Member Range, smallest first. */
export const MEMBER_RANGES: readonly MemberRange[] = [
  ...UPPER_BOUNDARIES,
  null,
].map((upTo, index) => ({
  position: index + 1,
  from: index === 0 ? 0 : (UPPER_BOUNDARIES[index - 1] ?? 0) + 1,
  upTo,
}));

/** The Member Range a count falls in. */
export function memberRangeOf({ count }: MemberRangeOfInput): MemberRange {
  const range = MEMBER_RANGES.find(
    ({ upTo }) => upTo === null || count <= upTo,
  );
  if (!range) throw new Error('The last Member Range has no upper boundary.');
  return range;
}
