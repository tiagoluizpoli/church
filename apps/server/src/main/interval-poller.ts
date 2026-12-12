import type { IntervalPollerOptions } from './interval-poller.types';

/**
 * An in-process interval for a background job. Skips a tick while the previous
 * one still runs, so a slow run never piles up concurrent ticks, and logs a
 * failed tick without stopping.
 */
export abstract class IntervalPoller {
  private readonly intervalMs: number;
  private readonly runAtStart: boolean;
  private readonly failureMessage: string;
  private readonly logError: (message: string) => void;
  private timer: ReturnType<typeof setInterval> | undefined;
  private inFlight: Promise<void> | undefined;

  constructor({
    intervalMs,
    runAtStart,
    failureMessage,
    logError,
  }: IntervalPollerOptions) {
    this.intervalMs = intervalMs;
    this.runAtStart = runAtStart;
    this.failureMessage = failureMessage;
    this.logError = logError;
  }

  /** One run of the job. */
  protected abstract runOnce(): Promise<unknown>;

  start(): void {
    if (this.runAtStart) this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  /** Stops scheduling and resolves once a tick already in flight has finished. */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.runOnce()
      .then(() => undefined)
      .catch((error: unknown) => {
        // Never the raw error: it may echo bound values (an email address in a
        // Postgres constraint message), so logs stay redacted (spec §6.6).
        const name = error instanceof Error ? error.name : 'UnknownError';
        this.logError(`${this.failureMessage}: ${name}`);
      })
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
