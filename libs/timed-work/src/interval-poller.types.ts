import type { LogError } from './timed-work-runner.types';

export interface IntervalPollerOptions {
  intervalMs: number;
  /** Runs one tick at start too, instead of waiting for the first interval. */
  runAtStart: boolean;
  /** The failed-tick log line, before the error's type. */
  failureMessage: string;
  /** Writes an error-level line on the server's logger (pino level 50). */
  logError: LogError;
}
