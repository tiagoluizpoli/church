export interface UseBlockAvailabilityInput {
  ministryId: string;
  cycleId: string;
}

/** What the board's Shift footers need to say who is available, and when to warn. */
export interface BlockAvailability {
  /** Answered available for every Shift of the block, by EventTimeBlock id. */
  availableByBlock: Map<string, number>;
  /** Asked Volunteers who have not answered yet. */
  pending: number;
  /** The deadline passed, or the Schedule is past asking. */
  answersClosed: boolean;
  /** A past Cycle is a record: it never warns. */
  past: boolean;
}
