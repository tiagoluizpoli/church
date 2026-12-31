/**
 * One person a stored Notification or queued message names (spec #1545,
 * section 8): the top-level fields that hold their name, their own words and
 * their IDs. Paths are read in the payload's `data` and `facts` alike.
 */
export interface NamedPersonEntry {
  userId: string;
  names: string[];
  words: string[];
  ids: string[];
}
