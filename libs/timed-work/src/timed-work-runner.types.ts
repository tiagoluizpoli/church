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
}

export interface RunDueInput {
  /** Once aborted, no further job starts. */
  signal?: AbortSignal;
}

export interface ITimedWorkRunner {
  /** Runs every due job at most once, one at a time, the one waiting longest first. */
  runDue(input: RunDueInput): Promise<void>;
}

export interface RunOneInput {
  job: TimedJob;
}

export interface RecordFailureInput {
  job: TimedJob;
  claim: TimedJobClaim;
  errorName: string;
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
