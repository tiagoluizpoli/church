import type {
  TimedJobClaim,
  TimedJobRepository,
  TimedJobState,
} from './timed-job.repository';
import type { TimedJob } from './timed-job.types';

export interface TimedWorkRunnerOptions {
  jobs: TimedJob[];
  repository: TimedJobRepository;
  /** A run past this counts as failed, and its claim goes stale. */
  runLimitMs: number;
  /** The longest retry wait; a job's own interval caps it too. */
  backoffCapMinutes: number;
  /** The failure in a row that sends the one error report. */
  reportAfterFailures: number;
  errorReporter: TimedWorkErrorReporter;
}

export interface TimedWorkErrorReport {
  error: Error;
  tags: Record<string, string>;
}

/** Sends an error to the app's error tracker. */
export interface TimedWorkErrorReporter {
  report(report: TimedWorkErrorReport): void;
}

/** Writes an error-level line on the app's logger. */
export type LogError = (message: string) => void;

export interface RunDueInput {
  /** Once aborted, no further job starts. */
  signal?: AbortSignal;
  /** Where a job that keeps failing is logged. */
  logError: LogError;
}

export interface ITimedWorkRunner {
  /** Runs every due job at most once, one at a time, the one waiting longest first. */
  runDue(input: RunDueInput): Promise<void>;
}

export interface RunOneInput {
  job: TimedJob;
  logError: LogError;
}

export interface RecordFailureInput {
  job: TimedJob;
  claim: TimedJobClaim;
  errorName: string;
  logError: LogError;
}

export interface TellFailureInput {
  job: TimedJob;
  attempts: number;
  errorName: string;
  logError: LogError;
}

export interface DueAtInput {
  job: TimedJob;
  state: TimedJobState | undefined;
}

export interface DueJob {
  job: TimedJob;
  dueAtMs: number;
}

export interface ErrorNameOfInput {
  error: unknown;
}
