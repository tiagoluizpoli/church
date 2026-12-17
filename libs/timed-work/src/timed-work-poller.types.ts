import type { ITimedWorkRunner } from './timed-work-runner.types';

export interface TimedWorkPollerOptions {
  runner: ITimedWorkRunner;
  /** How often it looks for due jobs. */
  intervalMs: number;
  /** Writes an error-level line on the app's logger. */
  logError: (message: string) => void;
}

export interface ITimedWorkPoller {
  start(): void;
  /** Starts no new job, and resolves once the current one has finished. */
  stop(): Promise<void>;
}
