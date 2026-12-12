import type { IElapsedCycleResolver } from '../domain/contracts/application/elapsed-cycle-resolver';

export interface ElapsedCyclePollerOptions {
  resolver: IElapsedCycleResolver;
  intervalMs: number;
  /** Writes an error-level line on the server's logger. */
  logError: (message: string) => void;
}
