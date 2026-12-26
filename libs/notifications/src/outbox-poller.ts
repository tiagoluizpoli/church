import { IntervalPoller } from '@lunalabs/timed-work';
import type { Tracing } from './observability';
import type { IOutboxDrainer } from './outbox-drainer.types';
import type { IOutboxPoller, OutboxPollerOptions } from './outbox-poller.types';

const FAILURE_MESSAGE = '[OutboxPoller] drain tick failed';

/**
 * The runtime host for the outbox drain, on the shared interval loop: it waits
 * one interval before its first tick, and each tick drains one batch in an
 * `outbox.tick` span.
 */
export class OutboxPoller extends IntervalPoller implements IOutboxPoller {
  private readonly drainer: IOutboxDrainer;
  private readonly batchSize: number;
  private readonly tracing: Tracing;

  constructor({
    drainer,
    intervalMs,
    batchSize,
    logError,
    tracing,
  }: OutboxPollerOptions) {
    super({
      intervalMs,
      runAtStart: false,
      failureMessage: FAILURE_MESSAGE,
      logError,
    });
    this.drainer = drainer;
    this.batchSize = batchSize;
    this.tracing = tracing;
  }

  protected runOnce(): Promise<unknown> {
    return this.tracing.inSpan({
      name: 'outbox.tick',
      run: () => this.drainer.drainOnce({ limit: this.batchSize }),
    });
  }
}
