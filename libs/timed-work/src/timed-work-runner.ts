import { addMilliseconds, now, toDate } from '@lunalabs/time';
import { nextRetryAt } from './retry-policy';
import type { TimedJobRepository } from './timed-job.repository';
import type { TimedJob } from './timed-job.types';
import { TimedJobFailedError } from './timed-job-failed-error';
import { TimedJobTimeoutError } from './timed-job-timeout-error';
import type {
  DueAtInput,
  DueJob,
  ErrorNameOfInput,
  ITimedWorkRunner,
  RecordFailureInput,
  RunDueInput,
  RunOneInput,
  TellFailureInput,
  TimedWorkErrorReporter,
  TimedWorkRunnerOptions,
} from './timed-work-runner.types';

const MINUTE_MS = 60_000;
const TIMED_OUT = Symbol('timed out');

/**
 * The one name the row, the line and the report carry. Never the raw error:
 * its message may echo personal data, a query or its values. drizzle leaves
 * its DrizzleQueryError named plain "Error", so that name gives way to the
 * class's.
 */
function errorNameOf({ error }: ErrorNameOfInput): string {
  if (!(error instanceof Error)) return 'UnknownError';
  const { name } = error;
  if (typeof name !== 'string' || name === '') return 'UnknownError';
  return name === 'Error' ? error.constructor.name || name : name;
}

/**
 * Runs Timed work's jobs: each tick claims every due job in turn, the one
 * waiting longest first, and runs it within the run limit. The row, not
 * memory, says when a job last succeeded, so a restart runs nothing early.
 */
export class TimedWorkRunner implements ITimedWorkRunner {
  private readonly jobs: TimedJob[];
  private readonly repository: TimedJobRepository;
  private readonly runLimitMs: number;
  private readonly backoffCapMinutes: number;
  private readonly reportAfterFailures: number;
  private readonly errorReporter: TimedWorkErrorReporter;

  constructor({
    jobs,
    repository,
    runLimitMs,
    backoffCapMinutes,
    reportAfterFailures,
    errorReporter,
  }: TimedWorkRunnerOptions) {
    this.jobs = jobs;
    this.repository = repository;
    this.runLimitMs = runLimitMs;
    this.backoffCapMinutes = backoffCapMinutes;
    this.reportAfterFailures = reportAfterFailures;
    this.errorReporter = errorReporter;
  }

  async runDue({ signal, logError }: RunDueInput): Promise<void> {
    const states = await this.repository.findByNames({
      names: this.jobs.map(({ name }) => name),
    });
    const byName = new Map(states.map((state) => [state.name, state]));
    // Sorted here, not in SQL: only the code knows each job's interval. The
    // claim alone decides whether a job is due.
    const due = this.jobs
      .map(
        (job): DueJob => ({
          job,
          dueAtMs: this.dueAtMs({ job, state: byName.get(job.name) }),
        }),
      )
      .sort(
        (a, b) => a.dueAtMs - b.dueAtMs || a.job.name.localeCompare(b.job.name),
      );
    for (const { job } of due) {
      if (signal?.aborted) return;
      await this.runOne({ job, logError });
    }
  }

  /**
   * When a job is or was due; a job that has never run waits longest. A
   * claimed row is due again once its claim goes stale.
   */
  private dueAtMs({ job, state }: DueAtInput): number {
    if (state?.claimedAt) return state.claimedAt.getTime() + this.runLimitMs;
    if (state?.retryAt) return state.retryAt.getTime();
    if (state?.lastSuccessAt) {
      return state.lastSuccessAt.getTime() + job.intervalMs;
    }
    return Number.NEGATIVE_INFINITY;
  }

  private async runOne({ job, logError }: RunOneInput): Promise<void> {
    const lostRunError = new TimedJobTimeoutError().name;
    const claimedAt = now();
    const lastSuccessCutoff = addMilliseconds({
      instant: claimedAt,
      milliseconds: -job.intervalMs,
    });
    const staleCutoff = addMilliseconds({
      instant: claimedAt,
      milliseconds: -this.runLimitMs,
    });
    const claim = await this.repository.claim({
      name: job.name,
      now: toDate({ instant: claimedAt }),
      successBefore: toDate({ instant: lastSuccessCutoff }),
      staleBefore: toDate({ instant: staleCutoff }),
      lostRunError,
    });
    if (!claim) return;
    if (claim.lostRun) {
      this.tellFailure({
        job,
        attempts: claim.attempts,
        errorName: lostRunError,
        logError,
      });
    }

    // A late finish writes too, but only while the row still has this claim.
    const finished = Promise.resolve()
      .then(() => job.run())
      .then(
        () =>
          this.repository.recordSuccess({
            name: job.name,
            claimedAt: claim.claimedAt,
            at: toDate({ instant: now() }),
          }),
        (error: unknown) =>
          this.recordFailure({
            job,
            claim,
            errorName: errorNameOf({ error }),
            logError,
          }),
      );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), this.runLimitMs);
    });
    const outcome = await Promise.race([finished, limit]).finally(() =>
      clearTimeout(timer),
    );
    if (outcome !== TIMED_OUT) return;
    // The late finish's own write failing has nowhere left to go.
    finished.catch(() => undefined);
    await this.recordFailure({
      job,
      claim,
      errorName: lostRunError,
      logError,
    });
  }

  private async recordFailure({
    job,
    claim,
    errorName,
    logError,
  }: RecordFailureInput): Promise<void> {
    const attempts = claim.attempts + 1;
    const retryAt = nextRetryAt({
      attempts,
      policy: {
        backoffCapMinutes: Math.min(
          this.backoffCapMinutes,
          job.intervalMs / MINUTE_MS,
        ),
      },
    });
    const written = await this.repository.recordFailure({
      name: job.name,
      claimedAt: claim.claimedAt,
      attempts,
      retryAt: toDate({ instant: retryAt }),
      lastError: errorName,
    });
    // A refused write is a late finish: a newer run owns the count.
    if (written) this.tellFailure({ job, attempts, errorName, logError });
  }

  /** From the report's failure on, a line per failure; the report itself once. */
  private tellFailure({
    job,
    attempts,
    errorName,
    logError,
  }: TellFailureInput): void {
    if (attempts < this.reportAfterFailures) return;
    logError(
      `[TimedWork] job ${job.name} failed ${attempts} times in a row: ${errorName}`,
    );
    if (attempts !== this.reportAfterFailures) return;
    this.errorReporter.report({
      error: new TimedJobFailedError(),
      tags: {
        // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
        timed_job: job.name,
        // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
        timed_job_error: errorName,
      },
    });
  }
}
