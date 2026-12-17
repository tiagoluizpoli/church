import { IntervalPoller } from './interval-poller';
import type {
  ITimedWorkPoller,
  TimedWorkPollerOptions,
} from './timed-work-poller.types';
import type { ITimedWorkRunner } from './timed-work-runner.types';

/**
 * Timed work's own loop, apart from the outbox's, so a slow job never delays
 * a message. It waits one interval before its first tick.
 */
export class TimedWorkPoller
  extends IntervalPoller
  implements ITimedWorkPoller
{
  private readonly runner: ITimedWorkRunner;
  private readonly stopping = new AbortController();
  private readonly logJobError: (message: string) => void;

  constructor({ runner, intervalMs, logError }: TimedWorkPollerOptions) {
    super({
      intervalMs,
      runAtStart: false,
      failureMessage: '[TimedWork] tick failed',
      logError,
    });
    this.runner = runner;
    this.logJobError = logError;
  }

  protected runOnce(): Promise<unknown> {
    return this.runner.runDue({
      signal: this.stopping.signal,
      logError: this.logJobError,
    });
  }

  override async stop(): Promise<void> {
    this.stopping.abort();
    await super.stop();
  }
}
