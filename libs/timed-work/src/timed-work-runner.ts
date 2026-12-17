import { addMilliseconds, now, toDate } from '@lunalabs/time';
import { nextRetryAt } from './outbox-retry-policy';
import type { TimedJobRepository } from './timed-job.repository';
import type { TimedJob } from './timed-job.types';
import { TimedJobTimeoutError } from './timed-job-timeout-error';
import type {
  DueAtInput,
  DueJob,
  ErrorNameOfInput,
  ITimedWorkRunner,
  RecordFailureInput,
  RunDueInput,
  RunOneInput,
  TimedWorkRunnerOptions,
} from './timed-work-runner.types';

const MINUTE_MS = 60_000;
const TIMED_OUT = Symbol('timed out');

/** Never the raw error: its message may echo personal data. */
function errorNameOf({ error }: ErrorNameOfInput): string {
  return error instanceof Error ? error.name : 'UnknownError';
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

  constructor({
    jobs,
    repository,
    runLimitMs,
    backoffCapMinutes,
  }: TimedWorkRunnerOptions) {
    this.jobs = jobs;
    this.repository = repository;
    this.runLimitMs = runLimitMs;
    this.backoffCapMinutes = backoffCapMinutes;
  }

  async runDue({ signal }: RunDueInput): Promise<void> {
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
      await this.runOne({ job });
    }
  }

  /** When a job is or was due; a job that has never run waits longest. */
  private dueAtMs({ job, state }: DueAtInput): number {
    if (state?.retryAt) return state.retryAt.getTime();
    if (state?.lastSuccessAt) {
      return state.lastSuccessAt.getTime() + job.intervalMs;
    }
    return Number.NEGATIVE_INFINITY;
  }

  private async runOne({ job }: RunOneInput): Promise<void> {
    const claimedAt = now();
    const claim = await this.repository.claim({
      name: job.name,
      now: toDate({ instant: claimedAt }),
      successBefore: toDate({
        instant: addMilliseconds({
          instant: claimedAt,
          milliseconds: -job.intervalMs,
        }),
      }),
      staleBefore: toDate({
        instant: addMilliseconds({
          instant: claimedAt,
          milliseconds: -this.runLimitMs,
        }),
      }),
      lostRunError: new TimedJobTimeoutError().name,
    });
    if (!claim) return;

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
          this.recordFailure({ job, claim, errorName: errorNameOf({ error }) }),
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
      errorName: new TimedJobTimeoutError().name,
    });
  }

  private recordFailure({
    job,
    claim,
    errorName,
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
    return this.repository.recordFailure({
      name: job.name,
      claimedAt: claim.claimedAt,
      attempts,
      retryAt: toDate({ instant: retryAt }),
      lastError: errorName,
    });
  }
}
