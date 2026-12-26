import { addMilliseconds, now, toDate } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  PruneSentOutboxJobDependencies,
  SentOutboxRows,
} from './prune-sent-outbox-job.types';

/**
 * Deletes sent rows past their retention, except those an inbox Notification
 * points at and the rows the app keeps as delivery history. A retention job,
 * so it never skips a tenant whose feature is switched off. One statement:
 * normally one interval of messages; it moves to batches if it ever nears the
 * run limit.
 */
export class PruneSentOutboxJob implements TimedJob {
  readonly name = 'outbox.prune-sent';
  readonly intervalMs: number;
  private readonly outboxRepository: SentOutboxRows;
  private readonly sentRetentionMs: number;

  constructor({ outboxRepository, policy }: PruneSentOutboxJobDependencies) {
    this.outboxRepository = outboxRepository;
    this.intervalMs = policy.sentPruneIntervalMs;
    this.sentRetentionMs = policy.sentRetentionMs;
  }

  async run(): Promise<void> {
    const cutoff = addMilliseconds({
      instant: now(),
      milliseconds: -this.sentRetentionMs,
    });
    const sentBefore = toDate({ instant: cutoff });
    await this.outboxRepository.deleteSentBefore({ sentBefore });
  }
}
