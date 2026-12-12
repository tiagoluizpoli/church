import { trace } from '@opentelemetry/api';
import type { IOutboxDrainer } from '../domain/contracts/application/outbox-drainer';
import type {
  IOutboxPoller,
  OutboxPollerOptions,
} from '../domain/contracts/application/outbox-poller';
import { SERVICE_NAME } from '../infrastructure/services/otel-tracing';
import { IntervalPoller } from './interval-poller';

const tracer = trace.getTracer(SERVICE_NAME);

/**
 * The runtime host for the outbox drain worker — an in-process interval,
 * one of the two implementation choices spec §6.4 explicitly leaves open.
 * A slow drain (many due messages, a sluggish EmailSender) never overlaps
 * the next tick against the same table.
 */
export class OutboxPoller extends IntervalPoller implements IOutboxPoller {
  private readonly drainer: IOutboxDrainer;
  private readonly batchSize: number;

  constructor({
    drainer,
    intervalMs,
    batchSize,
    logError,
  }: OutboxPollerOptions) {
    super({
      intervalMs,
      runAtStart: false,
      failureMessage: '[OutboxPoller] drain tick failed',
      logError,
    });
    this.drainer = drainer;
    this.batchSize = batchSize;
  }

  protected runOnce(): Promise<unknown> {
    // One span per tick, so the drain's SQL nests under it in the trace.
    return tracer.startActiveSpan('outbox.tick', (span) =>
      this.drainer
        .drainOnce({ limit: this.batchSize })
        .finally(() => span.end()),
    );
  }
}
