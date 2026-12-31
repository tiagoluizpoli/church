import type { Instant } from '@lunalabs/time';

export interface ClearExpiredLogNamesInput {
  /** When the job runs: an entry a year old at this Instant loses its names. */
  at: Instant;
  /** The most entries of one log a call clears. */
  limit: number;
}

/**
 * One Module's logs that keep a deleted account's name for a year (spec
 * #1545, section 11). Every Church's entries, whichever Modules are on.
 */
export interface ExpiredLogNameRepository {
  /**
   * Clears the names of at most `limit` year-old entries in each of its logs,
   * and answers the most it cleared in any one: below `limit`, none is left.
   */
  clearExpiredNames(input: ClearExpiredLogNamesInput): Promise<number>;
}
