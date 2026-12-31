import { addMilliseconds, now, toDate } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  PruneSentOutboxJobDependencies,
  SettledOutboxRows,
} from './prune-sent-outbox-job.types';

/**
 * Deletes sent rows past their retention, except those an inbox Notification
 * points at and the rows the app keeps as delivery history, and empties
 * failed rows past theirs. A retention job, so it never skips a tenant whose
 * feature is switched off. The sent rows go in one statement: normally one
 * interval of messages; it moves to batches if it ever nears the run limit. The
 * failed ones are emptied one batch a run.
 */
export class PruneSentOutboxJob implements TimedJob {
  readonly name = 'outbox.prune-sent';
  readonly intervalMs: number;
  private readonly outboxRepository: SettledOutboxRows;
  private readonly sentRetentionMs: number;
  private readonly failedRetentionMs: number;
  private readonly failedBatchSize: number;

  constructor({ outboxRepository, policy }: PruneSentOutboxJobDependencies) {
    this.outboxRepository = outboxRepository;
    this.intervalMs = policy.sentPruneIntervalMs;
    this.sentRetentionMs = policy.sentRetentionMs;
    this.failedRetentionMs = policy.failedRetentionMs;
    this.failedBatchSize = policy.failedBatchSize;
  }

  async run(): Promise<void> {
    const at = now();
    const sentCutoff = addMilliseconds({
      instant: at,
      milliseconds: -this.sentRetentionMs,
    });
    const sentBefore = toDate({ instant: sentCutoff });
    await this.outboxRepository.deleteSentBefore({ sentBefore });
    const failedCutoff = addMilliseconds({
      instant: at,
      milliseconds: -this.failedRetentionMs,
    });
    await this.outboxRepository.emptyFailedBefore({
      triedBefore: toDate({ instant: failedCutoff }),
      limit: this.failedBatchSize,
      at,
    });
  }
}
