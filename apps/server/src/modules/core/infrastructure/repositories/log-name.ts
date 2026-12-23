import { type SQL, sql } from 'drizzle-orm';
import type { LogNameInput } from './log-name.types';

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
  return sql<
    string | null
  >`case when ${timestamp} > ${at}::timestamptz - interval '1 year' then ${name} end`;
}
