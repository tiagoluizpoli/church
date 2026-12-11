import type { IElapsedCycleResolver } from '../domain/contracts/application/elapsed-cycle-resolver';
import type { ElapsedCyclePollerOptions } from './elapsed-cycle-poller.types';

/**
 * Keeps each Cycle's stored state in step with its dates for every reader
 * (#1588): resolves at start, then every interval. Skips a tick while the
 * previous one runs, like the OutboxPoller.
 */
export class ElapsedCyclePoller {
  private readonly resolver: IElapsedCycleResolver;
  private readonly intervalMs: number;
  private readonly logError: (message: string) => void;
  private timer: ReturnType<typeof setInterval> | undefined;
  private inFlight: Promise<void> | undefined;

  constructor({ resolver, intervalMs, logError }: ElapsedCyclePollerOptions) {
    this.resolver = resolver;
    this.intervalMs = intervalMs;
    this.logError = logError;
  }

  start(): void {
    this.tick();
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.resolver
      .resolveAll()
      .catch((error: unknown) => {
        // Only the error's type: the raw message may echo bound values.
        const name = error instanceof Error ? error.name : 'UnknownError';
        this.logError(`[ElapsedCyclePoller] tick failed: ${name}`);
      })
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
