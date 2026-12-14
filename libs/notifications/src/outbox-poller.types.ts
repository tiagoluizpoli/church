import type { Tracing } from './observability';
import type { IOutboxDrainer } from './outbox-drainer.types';

export interface OutboxPollerOptions {
  drainer: IOutboxDrainer;
  intervalMs: number;
  batchSize: number;
  /** Writes an error-level line on the app's logger. */
  logError: (message: string) => void;
  /** Each tick runs in an `outbox.tick` span, so the drain's work nests under it. */
  tracing: Tracing;
}

export interface IOutboxPoller {
  start(): void;
  /** Stops scheduling and resolves once a tick already in flight has finished. */
  stop(): Promise<void>;
}
