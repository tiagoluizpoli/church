import type { IElapsedCycleResolver } from './elapsed-cycle-resolver';

export interface ElapsedCyclePollerOptions {
  resolver: IElapsedCycleResolver;
  intervalMs: number;
  /** Writes an error-level line on the server's logger (pino level 50). */
  logError: (message: string) => void;
}

export interface IElapsedCyclePoller {
  start(): void;
  /** Stops scheduling and resolves once a tick already in flight has finished. */
  stop(): Promise<void>;
}
