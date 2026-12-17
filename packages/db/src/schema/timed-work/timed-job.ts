import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Timed work: one row per repeating job, keyed by its name, for the whole
 * platform. A job the code no longer has keeps its row, which is never read.
 */
export const timedJob = pgTable('timed_job', {
  name: text('name').primaryKey(),
  /** When it last finished well; null if never. */
  lastSuccessAt: timestamp('last_success_at', {
    withTimezone: true,
    mode: 'date',
  }),
  /** When to try again; set only after a failure. */
  retryAt: timestamp('retry_at', { withTimezone: true, mode: 'date' }),
  /** When the current run started; null if none runs. */
  claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'date' }),
  /** Failures in a row. */
  attempts: integer('attempts').default(0).notNull(),
  /** The last error's name, never its message. */
  lastError: text('last_error'),
});
