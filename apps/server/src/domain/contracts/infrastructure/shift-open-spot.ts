import type { Instant } from '@lunalabs/time';

/** Input of the shared "unfilled spot" Shift read (infrastructure `shiftHasOpenSpot`). */
export interface ShiftOpenSpotInput {
  /** A Shift starting at or before this Instant has started, so it has no open spot. */
  at: Instant;
}
