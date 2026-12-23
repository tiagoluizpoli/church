import type { Instant } from '@lunalabs/time';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export interface LogNameInput {
  /** The log entry's own time. */
  timestamp: AnyPgColumn;
  name: string;
  /** When the account is deleted. */
  at: Instant;
}
