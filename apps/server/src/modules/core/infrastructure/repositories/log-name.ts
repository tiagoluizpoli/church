import { type SQL, sql } from 'drizzle-orm';
import type {
  LogNameInput,
  YearAgoInput,
  YearOldInput,
} from './log-name.types';

/** A year before the given Instant, as the logs count it. */
function yearAgo({ at }: YearAgoInput): SQL {
  return sql`${at}::timestamptz - interval '1 year'`;
}

/**
 * The name a deletion writes beside a log entry's emptied link: only on entries
 * under a year old, since the yearly job would clear an older one at once
 * (spec #1545, section 11).
 */
export function logName({
  timestamp,
  name,
  at,
}: LogNameInput): SQL<string | null> {
  const cut = yearAgo({ at });
  return sql<string | null>`case when ${timestamp} > ${cut} then ${name} end`;
}

/** An entry a year old or older at `at`: the yearly job clears its names. `logName`'s exact opposite. */
export function isYearOld({ timestamp, at }: YearOldInput): SQL<boolean> {
  const cut = yearAgo({ at });
  return sql<boolean>`${timestamp} <= ${cut}`;
}
