import type { Tracing } from './observability';
import type { IOutboxDrainer } from './outbox-drainer.types';
import type { IOutboxPoller, OutboxPollerOptions } from './outbox-poller.types';

const FAILURE_MESSAGE = '[OutboxPoller] drain tick failed';

/**
 * The runtime host for the outbox drain: an in-process interval. A slow drain
 * (many due messages, a sluggish email provider) skips the next tick instead
 * of overlapping it against the same table, and a failed tick is logged
 * without stopping the interval.
 */
export class OutboxPoller implements IOutboxPoller {
  private readonly drainer: IOutboxDrainer;
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly logError: (message: string) => void;
  private readonly tracing: Tracing;
  private timer: ReturnType<typeof setInterval> | undefined;
  private inFlight: Promise<void> | undefined;

  constructor({
    drainer,
    intervalMs,
    batchSize,
    logError,
    tracing,
  }: OutboxPollerOptions) {
    this.drainer = drainer;
    this.intervalMs = intervalMs;
    this.batchSize = batchSize;
    this.logError = logError;
    this.tracing = tracing;
  }

  start(): void {
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.tracing
      .inSpan({
        name: 'outbox.tick',
        run: () => this.drainer.drainOnce({ limit: this.batchSize }),
      })
      .then(() => undefined)
      .catch((error: unknown) => {
        // Never the raw error: it may echo bound values (an email address in a
        // database constraint message), so logs stay redacted.
        const name = error instanceof Error ? error.name : 'UnknownError';
        this.logError(`${FAILURE_MESSAGE}: ${name}`);
      })
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
