import type { Instant } from '@lunalabs/time';
import type { MinistryId } from '../../branded-ids/ministry-id';

/** An EventTimeBlock's own bounds, and the Ministries that serve it. */
export interface ServedTimeBlock {
  startTime: Instant;
  endTime: Instant;
  ministryIds: MinistryId[];
}

/** How long before and after a block one Ministry works for it. */
export interface WorkingMinutes {
  prepMinutes: number;
  wrapUpMinutes: number;
}

/** One Ministry's Prep and Wrap-up in one Module. */
export interface MinistryWorkingMinutes extends WorkingMinutes {
  ministryId: MinistryId;
}

export interface IsTimeBlockRunningInput {
  block: ServedTimeBlock;
  /** The widest of each Ministry; one left out has neither. */
  minutesOf: ReadonlyMap<MinistryId, WorkingMinutes>;
  at: Instant;
}
