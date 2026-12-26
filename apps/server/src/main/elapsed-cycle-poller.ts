import { IntervalPoller } from '@lunalabs/timed-work';
import type {
  ElapsedCyclePollerOptions,
  IElapsedCyclePoller,
} from '@/modules/core/domain/contracts/application/elapsed-cycle-poller';
import type { IElapsedCycleResolver } from '@/modules/core/domain/contracts/application/elapsed-cycle-resolver';

/**
 * Keeps each Cycle's stored state in step with its dates for every reader
 * (#1588): resolves at start, then every interval.
 */
export class ElapsedCyclePoller
  extends IntervalPoller
  implements IElapsedCyclePoller
{
  private readonly resolver: IElapsedCycleResolver;

  constructor({ resolver, intervalMs, logError }: ElapsedCyclePollerOptions) {
    super({
      intervalMs,
      runAtStart: true,
      failureMessage: '[ElapsedCyclePoller] tick failed',
      logError,
    });
    this.resolver = resolver;
  }

  protected runOnce(): Promise<unknown> {
    return this.resolver.resolveAll();
  }
}
