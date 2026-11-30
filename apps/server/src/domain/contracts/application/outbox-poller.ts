import type { IOutboxDrainer } from './outbox-drainer';

export interface OutboxPollerOptions {
  drainer: IOutboxDrainer;
  intervalMs: number;
  batchSize: number;
  /** Writes an error-level line on the server's logger (pino level 50). */
  logError: (message: string) => void;
}

export interface IOutboxPoller {
  start(): void;
  /** Stops scheduling and resolves once a tick already in flight has finished. */
  stop(): Promise<void>;
}
