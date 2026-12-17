import { appConfig } from '@church/app-config';
import { timedJob } from '@church/db';
import {
  addMilliseconds,
  addMinutes,
  type Instant,
  parseInstant,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import {
  type TimedJob,
  type TimedJobRepository,
  type TimedJobState,
  TimedWorkPoller,
  TimedWorkRunner,
} from '@lunalabs/timed-work';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { DrizzleTimedJobRepository } from '@/modules/core/infrastructure/repositories/drizzle-timed-job.repository';
import {
  type CapturedReports,
  captureErrorReports,
  testErrorReporter,
} from '@/tests/test-support/error-report-capture';

const START = parseInstant({ value: '2027-03-01T12:00:00Z' });
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const { runLimitMs, backoffCapMinutes, reportAfterFailures } =
  appConfig.timedWork;
const EMAIL = 'ana.souza@example.com';
/** A real-time limit for the tests that let a run hang past it. */
const SHORT_LIMIT_MS = 50;

class SmtpRefusedError extends Error {
  override name = 'SmtpRefusedError';
}

interface FakeJob extends TimedJob {
  runs: number;
}

interface FakeJobInput {
  name: string;
  intervalMs?: number;
  run?: () => Promise<void>;
}

/** A job that counts its runs; `run` decides how each one ends. */
function fakeJob({
  name,
  intervalMs = HOUR_MS,
  run = async () => undefined,
}: FakeJobInput): FakeJob {
  const job: FakeJob = {
    name,
    intervalMs,
    runs: 0,
    run: () => {
      job.runs += 1;
      return run();
    },
  };
  return job;
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
}

/** A run that ends only when the test says so. */
function deferred(): Deferred {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface RunnerInput {
  jobs: TimedJob[];
  runLimitMs?: number;
  repository?: TimedJobRepository;
}

function runner({
  jobs,
  runLimitMs: limit = runLimitMs,
  repository = new DrizzleTimedJobRepository({ db: testDb }),
}: RunnerInput): TimedWorkRunner {
  return new TimedWorkRunner({
    jobs,
    repository,
    runLimitMs: limit,
    backoffCapMinutes,
    reportAfterFailures,
    errorReporter: testErrorReporter,
  });
}

/** The error lines the runner wrote, as the poller hands them to the logger. */
let lines: string[] = [];
function logError(message: string): void {
  lines.push(message);
}
let reports: CapturedReports;

beforeAll(() => {
  reports = captureErrorReports();
});

interface RowInput {
  name: string;
}

async function row({ name }: RowInput): Promise<TimedJobState | undefined> {
  // list-order: one row by primary key
  const [found] = await testDb
    .select()
    .from(timedJob)
    .where(eq(timedJob.name, name));
  return found;
}

async function seedRow(state: Partial<TimedJobState> & RowInput) {
  await testDb.insert(timedJob).values(state);
}

interface ClockInput {
  instant: Instant;
}

function at({ instant }: ClockInput): void {
  setTestClock({ instant });
}

interface MinutesInput {
  minutes: number;
}

function afterStart({ minutes }: MinutesInput): Instant {
  return addMinutes({ instant: START, minutes });
}

function dateAfterStart({ minutes }: MinutesInput): Date {
  return toDate({ instant: afterStart({ minutes }) });
}

beforeEach(async () => {
  await truncateAll();
  at({ instant: START });
  lines = [];
  reports.clear();
});

describe('TimedWorkRunner: when a job runs (integration)', () => {
  it('runs a job that has never run at once, and records its success', async () => {
    const job = fakeJob({ name: 'test.never-run' });

    await runner({ jobs: [job] }).runDue({ logError });

    expect(job.runs).toBe(1);
    expect(await row({ name: job.name })).toEqual({
      name: job.name,
      lastSuccessAt: toDate({ instant: START }),
      retryAt: null,
      claimedAt: null,
      attempts: 0,
      lastError: null,
    });
  });

  it('runs nothing again inside the interval, even after a restart', async () => {
    const job = fakeJob({ name: 'test.hourly' });
    await runner({ jobs: [job] }).runDue({ logError });

    at({
      instant: addMilliseconds({ instant: START, milliseconds: HOUR_MS - 1 }),
    });
    await runner({ jobs: [job] }).runDue({ logError });

    expect(job.runs).toBe(1);
  });

  it('runs an overdue job once, not once per missed interval', async () => {
    const job = fakeJob({ name: 'test.overdue' });
    await runner({ jobs: [job] }).runDue({ logError });

    at({ instant: afterStart({ minutes: 5 * 60 + 30 }) });
    const restarted = runner({ jobs: [job] });
    await restarted.runDue({ logError });
    await restarted.runDue({ logError });

    expect(job.runs).toBe(2);
    expect((await row({ name: job.name }))?.lastSuccessAt).toEqual(
      dateAfterStart({ minutes: 5 * 60 + 30 }),
    );
  });

  it('applies a shorter and a longer interval to an existing row', async () => {
    const lastSuccessAt = dateAfterStart({ minutes: -30 });
    await seedRow({ name: 'test.shorter', lastSuccessAt });
    await seedRow({ name: 'test.longer', lastSuccessAt });
    // Both rows were written by an hourly job.
    const shorter = fakeJob({
      name: 'test.shorter',
      intervalMs: 20 * MINUTE_MS,
    });
    const longer = fakeJob({ name: 'test.longer', intervalMs: 2 * HOUR_MS });

    await runner({ jobs: [shorter] }).runDue({ logError });
    at({ instant: afterStart({ minutes: 89 }) });
    await runner({ jobs: [longer] }).runDue({ logError });
    expect([shorter.runs, longer.runs]).toEqual([1, 0]);

    at({ instant: afterStart({ minutes: 90 }) });
    await runner({ jobs: [longer] }).runDue({ logError });
    expect(longer.runs).toBe(1);
  });

  it('leaves a row whose job no longer exists alone', async () => {
    const removed: TimedJobState = {
      name: 'test.removed',
      lastSuccessAt: dateAfterStart({ minutes: -24 * 60 }),
      retryAt: dateAfterStart({ minutes: -60 }),
      claimedAt: dateAfterStart({ minutes: -120 }),
      attempts: 3,
      lastError: 'SmtpRefusedError',
    };
    await seedRow(removed);

    await runner({ jobs: [fakeJob({ name: 'test.kept' })] }).runDue({
      logError,
    });

    expect(await row({ name: removed.name })).toEqual(removed);
  });
});

describe('TimedWorkRunner: two runners at once (integration)', () => {
  /** Holds every claim until `count` runners reach it, so they claim together. */
  function claimingTogether({ count }: { count: number }): TimedJobRepository {
    const repository = new DrizzleTimedJobRepository({ db: testDb });
    let waiting = 0;
    const together = deferred();
    return {
      findByNames: (input) => repository.findByNames(input),
      recordSuccess: (input) => repository.recordSuccess(input),
      recordFailure: (input) => repository.recordFailure(input),
      claim: async (input) => {
        waiting += 1;
        if (waiting === count) together.resolve();
        await together.promise;
        return repository.claim(input);
      },
    };
  }

  it('gives one run of a job that has never run', async () => {
    const job = fakeJob({ name: 'test.race-new' });
    const repository = claimingTogether({ count: 2 });

    await Promise.all([
      runner({ jobs: [job], repository }).runDue({ logError }),
      runner({ jobs: [job], repository }).runDue({ logError }),
    ]);

    expect(job.runs).toBe(1);
  });

  it('gives one run of a due job that has run before', async () => {
    await seedRow({
      name: 'test.race-due',
      lastSuccessAt: dateAfterStart({ minutes: -2 * 60 }),
    });
    const job = fakeJob({ name: 'test.race-due' });
    const repository = claimingTogether({ count: 2 });

    await Promise.all([
      runner({ jobs: [job], repository }).runDue({ logError }),
      runner({ jobs: [job], repository }).runDue({ logError }),
    ]);

    expect(job.runs).toBe(1);
  });
});

describe('TimedWorkRunner: a failing job (integration)', () => {
  const failing = () =>
    fakeJob({
      name: 'test.failing',
      run: async () => {
        throw new SmtpRefusedError('550 refused for ana.souza@example.com');
      },
    });

  it('waits 2, 4, 8, 16, 32, then 60 minutes, and keeps trying', async () => {
    const job = failing();
    const waits: number[] = [];
    let clock = START;
    for (let failure = 1; failure <= 8; failure += 1) {
      at({ instant: clock });
      await runner({ jobs: [job] }).runDue({ logError });
      const retryAt = (await row({ name: job.name }))?.retryAt;
      if (!retryAt) throw new Error('no retry time');
      const wait =
        (retryAt.getTime() - toDate({ instant: clock }).getTime()) / MINUTE_MS;
      waits.push(wait);
      // Just before the retry time it waits; at it, it runs.
      at({
        instant: addMilliseconds({
          instant: clock,
          milliseconds: wait * MINUTE_MS - 1,
        }),
      });
      await runner({ jobs: [job] }).runDue({ logError });
      expect(job.runs).toBe(failure);
      clock = addMinutes({ instant: clock, minutes: wait });
    }

    expect(waits).toEqual([2, 4, 8, 16, 32, 60, 60, 60]);
    expect((await row({ name: job.name }))?.attempts).toBe(8);
  });

  it('never waits longer than its own interval', async () => {
    const job = fakeJob({
      name: 'test.failing-often',
      intervalMs: 10 * MINUTE_MS,
      run: async () => {
        throw new SmtpRefusedError('refused');
      },
    });
    const waits: number[] = [];
    let clock = START;
    for (let failure = 1; failure <= 5; failure += 1) {
      at({ instant: clock });
      await runner({ jobs: [job] }).runDue({ logError });
      const retryAt = (await row({ name: job.name }))?.retryAt;
      if (!retryAt) throw new Error('no retry time');
      const wait =
        (retryAt.getTime() - toDate({ instant: clock }).getTime()) / MINUTE_MS;
      waits.push(wait);
      clock = addMinutes({ instant: clock, minutes: wait });
    }

    expect(waits).toEqual([2, 4, 8, 10, 10]);
  });

  it("keeps the error's name and never its message", async () => {
    const job = failing();

    await runner({ jobs: [job] }).runDue({ logError });

    expect(await row({ name: job.name })).toEqual({
      name: job.name,
      lastSuccessAt: null,
      retryAt: dateAfterStart({ minutes: 2 }),
      claimedAt: null,
      attempts: 1,
      lastError: 'SmtpRefusedError',
    });
  });

  it('clears the count, the retry time and the error on a success', async () => {
    let fail = true;
    const job = fakeJob({
      name: 'test.recovers',
      run: async () => {
        if (fail) throw new SmtpRefusedError('refused');
      },
    });
    await runner({ jobs: [job] }).runDue({ logError });
    at({ instant: afterStart({ minutes: 2 }) });
    await runner({ jobs: [job] }).runDue({ logError });
    expect((await row({ name: job.name }))?.attempts).toBe(2);

    fail = false;
    at({ instant: afterStart({ minutes: 6 }) });
    await runner({ jobs: [job] }).runDue({ logError });

    expect(await row({ name: job.name })).toEqual({
      name: job.name,
      lastSuccessAt: dateAfterStart({ minutes: 6 }),
      retryAt: null,
      claimedAt: null,
      attempts: 0,
      lastError: null,
    });
  });
});

describe('TimedWorkRunner: the run limit (integration)', () => {
  it('counts a run past its limit as failed and runs the next job', async () => {
    const hang = deferred();
    const hanging = fakeJob({ name: 'test.a-hangs', run: () => hang.promise });
    const next = fakeJob({ name: 'test.b-next' });

    await runner({ jobs: [hanging, next], runLimitMs: SHORT_LIMIT_MS }).runDue({
      logError,
    });

    expect(next.runs).toBe(1);
    expect(await row({ name: hanging.name })).toEqual({
      name: hanging.name,
      lastSuccessAt: null,
      retryAt: dateAfterStart({ minutes: 2 }),
      claimedAt: null,
      attempts: 1,
      lastError: 'TimedJobTimeoutError',
    });
    hang.resolve();
  });

  interface LateFinishInput {
    finish: (late: Deferred) => void;
    recorded: (
      repository: DrizzleTimedJobRepository,
    ) => ReturnType<typeof vi.spyOn>;
  }

  /**
   * A run passes its limit; once it is due again, a newer run claims the row
   * and is still running when the first one finishes.
   */
  async function lateFinishAfterNewerClaim({
    finish,
    recorded,
  }: LateFinishInput) {
    const repository = new DrizzleTimedJobRepository({ db: testDb });
    const spy = recorded(repository);
    const late = deferred();
    const newer = deferred();
    const job = fakeJob({
      name: 'test.late',
      run: () => (job.runs === 1 ? late : newer).promise,
    });
    await runner({
      jobs: [job],
      repository,
      runLimitMs: SHORT_LIMIT_MS,
    }).runDue({ logError });
    const callsBefore = spy.mock.calls.length;

    at({ instant: afterStart({ minutes: 2 }) });
    const newerTick = runner({ jobs: [job], repository }).runDue({ logError });
    await vi.waitFor(() => expect(job.runs).toBe(2));
    const claimedByNewer = await row({ name: job.name });
    expect(claimedByNewer?.claimedAt).toEqual(dateAfterStart({ minutes: 2 }));

    finish(late);
    await vi.waitFor(() => expect(spy.mock.calls.length).toBe(callsBefore + 1));
    await spy.mock.results.at(-1)?.value;

    expect(await row({ name: job.name })).toEqual(claimedByNewer);
    newer.resolve();
    await newerTick;
  }

  it('lets a late success change nothing once a newer run has claimed the row', async () => {
    await lateFinishAfterNewerClaim({
      finish: (late) => late.resolve(),
      recorded: (repository) => vi.spyOn(repository, 'recordSuccess'),
    });
  });

  it('lets a late failure change nothing once a newer run has claimed the row', async () => {
    await lateFinishAfterNewerClaim({
      finish: (late) => late.reject(new SmtpRefusedError('refused')),
      recorded: (repository) => vi.spyOn(repository, 'recordFailure'),
    });
  });

  it('lets a late success change nothing before the job is due again', async () => {
    const repository = new DrizzleTimedJobRepository({ db: testDb });
    const recorded = vi.spyOn(repository, 'recordSuccess');
    const late = deferred();
    const job = fakeJob({ name: 'test.late-alone', run: () => late.promise });
    await runner({
      jobs: [job],
      repository,
      runLimitMs: SHORT_LIMIT_MS,
    }).runDue({ logError });
    const timedOut = await row({ name: job.name });

    late.resolve();
    await vi.waitFor(() => expect(recorded).toHaveBeenCalledTimes(1));
    await recorded.mock.results[0]?.value;

    expect(await row({ name: job.name })).toEqual(timedOut);
    expect(timedOut?.lastError).toBe('TimedJobTimeoutError');
  });

  it("takes a dead server's claim again after the limit, counted as one failure", async () => {
    await seedRow({
      name: 'test.orphaned',
      lastSuccessAt: dateAfterStart({ minutes: -3 * 60 }),
      claimedAt: dateAfterStart({ minutes: -9 }),
    });
    const seen: (TimedJobState | undefined)[] = [];
    const job = fakeJob({
      name: 'test.orphaned',
      run: async () => {
        seen.push(await row({ name: 'test.orphaned' }));
        throw new SmtpRefusedError('refused');
      },
    });

    await runner({ jobs: [job] }).runDue({ logError });
    expect(job.runs).toBe(0);

    at({ instant: afterStart({ minutes: 1 }) });
    await runner({ jobs: [job] }).runDue({ logError });

    expect(job.runs).toBe(1);
    expect(seen[0]).toMatchObject({
      claimedAt: dateAfterStart({ minutes: 1 }),
      attempts: 1,
      lastError: 'TimedJobTimeoutError',
    });
    // Its own failure is the second in a row: a 4-minute wait.
    expect(await row({ name: job.name })).toMatchObject({
      attempts: 2,
      retryAt: dateAfterStart({ minutes: 5 }),
      lastError: 'SmtpRefusedError',
    });
  });
});

describe('TimedWorkRunner: several due (integration)', () => {
  it('runs the one waiting longest first, a never-run job before all', async () => {
    const order: string[] = [];
    const job = (name: string) =>
      fakeJob({ name, run: async () => void order.push(name) });
    await seedRow({
      name: 'test.due-2h-ago',
      lastSuccessAt: dateAfterStart({ minutes: -3 * 60 }),
    });
    await seedRow({
      name: 'test.due-1h-ago',
      lastSuccessAt: dateAfterStart({ minutes: -2 * 60 }),
    });
    await seedRow({
      name: 'test.retry-30m-ago',
      lastSuccessAt: dateAfterStart({ minutes: -24 * 60 }),
      retryAt: dateAfterStart({ minutes: -30 }),
      attempts: 1,
      lastError: 'SmtpRefusedError',
    });
    await seedRow({
      name: 'test.not-due',
      lastSuccessAt: dateAfterStart({ minutes: -30 }),
    });

    await runner({
      jobs: [
        job('test.retry-30m-ago'),
        job('test.not-due'),
        job('test.due-1h-ago'),
        job('test.never-run'),
        job('test.due-2h-ago'),
      ],
    }).runDue({ logError });

    expect(order).toEqual([
      'test.never-run',
      'test.due-2h-ago',
      'test.due-1h-ago',
      'test.retry-30m-ago',
    ]);
  });

  it('runs an abandoned job after one due for 2 hours: its claim went stale 1 minute ago', async () => {
    const order: string[] = [];
    const job = (name: string) =>
      fakeJob({ name, run: async () => void order.push(name) });
    const staleOneMinuteAgo = dateAfterStart({
      minutes: -runLimitMs / MINUTE_MS - 1,
    });
    await seedRow({
      name: 'test.abandoned',
      lastSuccessAt: dateAfterStart({ minutes: -24 * 60 }),
      retryAt: dateAfterStart({ minutes: -5 * 60 }),
      attempts: 1,
      lastError: 'SmtpRefusedError',
      claimedAt: staleOneMinuteAgo,
    });
    await seedRow({
      name: 'test.abandoned-never-succeeded',
      claimedAt: staleOneMinuteAgo,
    });
    await seedRow({
      name: 'test.due-2h-ago',
      lastSuccessAt: dateAfterStart({ minutes: -3 * 60 }),
    });

    await runner({
      jobs: [
        job('test.abandoned'),
        job('test.abandoned-never-succeeded'),
        job('test.due-2h-ago'),
      ],
    }).runDue({ logError });

    expect(order).toEqual([
      'test.due-2h-ago',
      'test.abandoned',
      'test.abandoned-never-succeeded',
    ]);
  });

  it('keeps running the others when one job always hangs and one always fails', async () => {
    const hanging = fakeJob({
      name: 'test.a-hangs',
      run: () => new Promise(() => undefined),
    });
    const failing = fakeJob({
      name: 'test.b-fails',
      run: async () => {
        throw new SmtpRefusedError('refused');
      },
    });
    const healthy = fakeJob({ name: 'test.c-healthy' });
    const jobs = [hanging, failing, healthy];

    for (const minutes of [0, 2 * 60, 4 * 60]) {
      at({ instant: afterStart({ minutes }) });
      await runner({ jobs, runLimitMs: SHORT_LIMIT_MS }).runDue({ logError });
    }

    expect([hanging.runs, failing.runs, healthy.runs]).toEqual([3, 3, 3]);
  });
});

describe('TimedWorkPoller: shutdown (integration)', () => {
  it('starts no new job and waits for the current one', async () => {
    const current = deferred();
    const first = fakeJob({
      name: 'test.a-current',
      run: () => current.promise,
    });
    const second = fakeJob({ name: 'test.b-next' });
    const poller = new TimedWorkPoller({
      runner: runner({ jobs: [first, second] }),
      intervalMs: 10,
      logError: () => undefined,
    });
    poller.start();
    await vi.waitFor(() => expect(first.runs).toBe(1));

    let stopped = false;
    const stopping = poller.stop().then(() => {
      stopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stopped).toBe(false);

    current.resolve();
    await stopping;

    expect(second.runs).toBe(0);
    expect((await row({ name: first.name }))?.lastSuccessAt).toEqual(
      toDate({ instant: START }),
    );
  });
});

interface FailUntilInput {
  job: TimedJob;
  failures: number;
  limit?: number;
}

/** Runs the job at each retry time until its row counts `failures` in a row. */
async function failUntil({ job, failures, limit }: FailUntilInput) {
  for (;;) {
    const state = await row({ name: job.name });
    if ((state?.attempts ?? 0) >= failures) return;
    if (state?.retryAt)
      at({ instant: parseInstant({ value: state.retryAt.toISOString() }) });
    await runner({ jobs: [job], runLimitMs: limit }).runDue({ logError });
  }
}

interface ReportTagsInput {
  job?: string;
  error: string;
}

/** The report's tags as the tracker receives them. */
function reportTags({ job, error }: ReportTagsInput): Record<string, string> {
  return {
    // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
    ...(job && { timed_job: job }),
    // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
    timed_job_error: error,
  };
}

function jobLines(): string[] {
  return lines.filter((line) => line.startsWith('[TimedWork] job '));
}

describe('TimedWorkRunner: telling the owner (integration)', () => {
  const failing = () =>
    fakeJob({
      name: 'test.failing',
      run: async () => {
        throw new SmtpRefusedError(`550 refused for ${EMAIL}`);
      },
    });

  it('sends nothing for failures 1 to 4, one report and one line at the 5th, a line only from the 6th', async () => {
    const job = failing();

    await failUntil({ job, failures: 4 });
    expect(jobLines()).toEqual([]);
    expect(await reports.settle()).toEqual([]);

    await failUntil({ job, failures: 5 });
    expect(jobLines()).toEqual([
      '[TimedWork] job test.failing failed 5 times in a row: SmtpRefusedError',
    ]);
    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject(
      reportTags({ job: 'test.failing', error: 'SmtpRefusedError' }),
    );
    expect(events[0]?.exception).toMatchObject({
      values: [{ type: 'TimedJobFailedError' }],
    });

    await failUntil({ job, failures: 7 });
    expect(jobLines()).toEqual([
      '[TimedWork] job test.failing failed 5 times in a row: SmtpRefusedError',
      '[TimedWork] job test.failing failed 6 times in a row: SmtpRefusedError',
      '[TimedWork] job test.failing failed 7 times in a row: SmtpRefusedError',
    ]);
    expect(await reports.settle()).toHaveLength(1);
    expect(reports.envelopes.join('\n')).not.toContain(EMAIL);
    expect(lines.join('\n')).not.toContain(EMAIL);
  });

  it('reports again after a success and five new failures in a row', async () => {
    let fail = true;
    const job = fakeJob({
      name: 'test.recovers',
      run: async () => {
        if (fail) throw new SmtpRefusedError('refused');
      },
    });
    await failUntil({ job, failures: 5 });
    fail = false;
    const retryAt = (await row({ name: job.name }))?.retryAt;
    if (!retryAt) throw new Error('no retry time');
    at({ instant: parseInstant({ value: retryAt.toISOString() }) });
    await runner({ jobs: [job] }).runDue({ logError });
    expect((await row({ name: job.name }))?.attempts).toBe(0);

    fail = true;
    at({ instant: afterStart({ minutes: 24 * 60 }) });
    await failUntil({ job, failures: 5 });

    expect(await reports.settle()).toHaveLength(2);
    expect(jobLines()).toEqual([
      '[TimedWork] job test.recovers failed 5 times in a row: SmtpRefusedError',
      '[TimedWork] job test.recovers failed 5 times in a row: SmtpRefusedError',
    ]);
  });

  it('counts runs past their limit towards the five', async () => {
    const job = fakeJob({
      name: 'test.hangs',
      run: () => new Promise(() => undefined),
    });

    await failUntil({ job, failures: 5, limit: SHORT_LIMIT_MS });

    expect(jobLines()).toEqual([
      '[TimedWork] job test.hangs failed 5 times in a row: TimedJobTimeoutError',
    ]);
    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject(
      reportTags({ job: 'test.hangs', error: 'TimedJobTimeoutError' }),
    );
  });

  it("counts a dead server's lost run as the 5th, then its own failure as the 6th", async () => {
    await seedRow({
      name: 'test.failing',
      retryAt: dateAfterStart({ minutes: -20 }),
      claimedAt: dateAfterStart({ minutes: -11 }),
      attempts: 4,
      lastError: 'SmtpRefusedError',
    });

    await runner({ jobs: [failing()] }).runDue({ logError });

    expect(jobLines()).toEqual([
      '[TimedWork] job test.failing failed 5 times in a row: TimedJobTimeoutError',
      '[TimedWork] job test.failing failed 6 times in a row: SmtpRefusedError',
    ]);
    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject(
      reportTags({ error: 'TimedJobTimeoutError' }),
    );
  });

  it("counts a dead server's lost run as the 4th, then reports its own failure as the 5th", async () => {
    await seedRow({
      name: 'test.failing',
      claimedAt: dateAfterStart({ minutes: -11 }),
      attempts: 3,
      lastError: 'TimedJobTimeoutError',
    });

    await runner({ jobs: [failing()] }).runDue({ logError });

    expect(jobLines()).toEqual([
      '[TimedWork] job test.failing failed 5 times in a row: SmtpRefusedError',
    ]);
    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject(
      reportTags({ error: 'SmtpRefusedError' }),
    );
  });

  it('says nothing for a late failure once a newer run has claimed the row', async () => {
    await seedRow({
      name: 'test.late',
      retryAt: dateAfterStart({ minutes: -1 }),
      attempts: 4,
      lastError: 'SmtpRefusedError',
    });
    const repository = new DrizzleTimedJobRepository({ db: testDb });
    const recorded = vi.spyOn(repository, 'recordFailure');
    const late = deferred();
    const newer = deferred();
    const job = fakeJob({
      name: 'test.late',
      run: () => (job.runs === 1 ? late : newer).promise,
    });
    await runner({
      jobs: [job],
      repository,
      runLimitMs: SHORT_LIMIT_MS,
    }).runDue({ logError });
    expect(jobLines()).toHaveLength(1);

    at({ instant: afterStart({ minutes: 60 }) });
    const newerTick = runner({ jobs: [job], repository }).runDue({ logError });
    await vi.waitFor(() => expect(job.runs).toBe(2));
    late.reject(new SmtpRefusedError('refused'));
    await vi.waitFor(() => expect(recorded).toHaveBeenCalledTimes(2));
    await recorded.mock.results[1]?.value;

    expect(jobLines()).toEqual([
      '[TimedWork] job test.late failed 5 times in a row: TimedJobTimeoutError',
    ]);
    expect(await reports.settle()).toHaveLength(1);
    newer.resolve();
    await newerTick;
  });

  it('lets a late failure change nothing, and say nothing, before the job is due again', async () => {
    await seedRow({
      name: 'test.late-alone',
      retryAt: dateAfterStart({ minutes: -1 }),
      attempts: 4,
      lastError: 'SmtpRefusedError',
    });
    const repository = new DrizzleTimedJobRepository({ db: testDb });
    const recorded = vi.spyOn(repository, 'recordFailure');
    const late = deferred();
    const job = fakeJob({ name: 'test.late-alone', run: () => late.promise });
    await runner({
      jobs: [job],
      repository,
      runLimitMs: SHORT_LIMIT_MS,
    }).runDue({ logError });
    const timedOut = await row({ name: job.name });

    late.reject(new SmtpRefusedError('refused'));
    await vi.waitFor(() => expect(recorded).toHaveBeenCalledTimes(2));
    await recorded.mock.results[1]?.value;

    expect(await row({ name: job.name })).toEqual(timedOut);
    expect(timedOut).toMatchObject({
      attempts: 5,
      lastError: 'TimedJobTimeoutError',
    });
    expect(jobLines()).toEqual([
      '[TimedWork] job test.late-alone failed 5 times in a row: TimedJobTimeoutError',
    ]);
    expect(await reports.settle()).toHaveLength(1);
  });
});

describe('TimedWorkRunner: the error name (integration)', () => {
  it('names a failed query DrizzleQueryError, and none of its query, values or cause leaves', async () => {
    const thrown: unknown[] = [];
    const job = fakeJob({
      name: 'test.query-fails',
      run: async () => {
        await testDb.execute(sql`select ${EMAIL}::int`).catch((error) => {
          thrown.push(error);
          throw error;
        });
      },
    });

    await failUntil({ job, failures: 5 });

    // The raw error does carry the address, in its values and its cause.
    expect(thrown[0]).toMatchObject({
      params: [EMAIL],
      cause: { message: expect.stringContaining(EMAIL) },
    });

    const state = await row({ name: job.name });
    expect(state?.lastError).toBe('DrizzleQueryError');
    expect(jobLines()).toEqual([
      '[TimedWork] job test.query-fails failed 5 times in a row: DrizzleQueryError',
    ]);
    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(events[0]?.tags).toMatchObject(
      reportTags({ error: 'DrizzleQueryError' }),
    );
    const leaked = [JSON.stringify(state), ...lines, ...reports.envelopes];
    for (const text of leaked) {
      expect(text).not.toContain(EMAIL);
      expect(text).not.toContain('select');
    }
  });

  it('names an error UnknownError when its name is not a non-empty string', async () => {
    for (const name of [undefined, '', 42]) {
      await truncateAll();
      await seedRow({
        name: 'test.odd-name',
        retryAt: dateAfterStart({ minutes: -1 }),
        attempts: 1,
        lastError: 'PrevError',
      });
      const job = fakeJob({
        name: 'test.odd-name',
        run: async () => {
          throw Object.assign(new Error(EMAIL), { name });
        },
      });

      await runner({ jobs: [job] }).runDue({ logError });

      expect((await row({ name: job.name }))?.lastError).toBe('UnknownError');
    }
  });
});

describe('DrizzleTimedJobRepository: telling a lost run from a retry (integration)', () => {
  const repository = () => new DrizzleTimedJobRepository({ db: testDb });
  const claimAt = (minutes: number) =>
    repository().claim({
      name: 'test.claimed',
      now: dateAfterStart({ minutes }),
      successBefore: dateAfterStart({ minutes: minutes - 60 }),
      staleBefore: dateAfterStart({ minutes: minutes - 10 }),
      lostRunError: 'TimedJobTimeoutError',
    });

  it('reads a lost run after ordinary failures as lost', async () => {
    await seedRow({
      name: 'test.claimed',
      retryAt: dateAfterStart({ minutes: -15 }),
      claimedAt: dateAfterStart({ minutes: -10 }),
      attempts: 2,
      lastError: 'SmtpRefusedError',
    });

    expect(await claimAt(0)).toMatchObject({ attempts: 3, lostRun: true });
  });

  it('reads two lost runs in a row each as lost', async () => {
    await seedRow({
      name: 'test.claimed',
      claimedAt: dateAfterStart({ minutes: -10 }),
    });

    expect(await claimAt(0)).toMatchObject({ attempts: 1, lostRun: true });
    expect(await claimAt(10)).toMatchObject({ attempts: 2, lostRun: true });
  });

  it('does not read an ordinary retry or a first run as lost', async () => {
    expect(await claimAt(0)).toMatchObject({ attempts: 0, lostRun: false });
    await testDb
      .update(timedJob)
      .set({
        claimedAt: null,
        attempts: 3,
        retryAt: dateAfterStart({ minutes: 5 }),
        lastError: 'SmtpRefusedError',
      })
      .where(eq(timedJob.name, 'test.claimed'));

    expect(await claimAt(5)).toMatchObject({ attempts: 3, lostRun: false });
  });
});
