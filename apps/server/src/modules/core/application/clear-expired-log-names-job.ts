import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { ClearExpiredLogNamesJobDependencies } from '../domain/contracts/application/clear-expired-log-names-job';
import type { ExpiredLogNameRepository } from '../domain/contracts/infrastructure/expired-log-name.repository';

/**
 * Clears the names an Account deletion left in the logs once their entry is
 * a year old (LGPD art. 16, spec #1545 section 11), in every Church and
 * whichever Modules are on: a legal job never filters. It clears batch after
 * batch in one run, each batch its own statement, because a name may not
 * outlive its year waiting for the next day's run.
 */
export class ClearExpiredLogNamesJob implements TimedJob {
  readonly name = 'logs.clear-expired-names';
  readonly intervalMs: number;
  private readonly logs: ExpiredLogNameRepository[];
  private readonly batchSize: number;

  constructor({ logs, policy }: ClearExpiredLogNamesJobDependencies) {
    this.logs = logs;
    this.intervalMs = policy.clearIntervalMs;
    this.batchSize = policy.clearBatchSize;
  }

  async run(): Promise<void> {
    const at = now();
    const limit = this.batchSize;
    for (const log of this.logs) {
      let cleared: number;
      do {
        cleared = await log.clearExpiredNames({ at, limit });
      } while (cleared >= limit);
    }
  }
}
