import type { Instant } from '@lunalabs/time';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export interface LogNameInput {
  /** The log entry's own time. */
  timestamp: AnyPgColumn;
  name: string;
  /** When the account is deleted. */
  at: Instant;
}

export interface YearAgoInput {
  at: Instant;
}

export interface YearOldInput {
  /** The log entry's own time. */
  timestamp: AnyPgColumn;
  /** When the yearly job runs. */
  at: Instant;
}
