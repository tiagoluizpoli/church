import { addMilliseconds, now, toDate } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  PruneSentOutboxJobDependencies,
  SentOutboxRows,
} from './prune-sent-outbox-job.types';

/**
 * Deletes sent rows past their retention, except those a Notification or an
 * Invitation's delivery history still reads. A retention job, so it never
 * filters by Module state. One statement: normally one interval of messages;
 * it moves to batches if it ever nears the run limit.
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
    await this.outboxRepository.deleteSentBefore({
      sentBefore: toDate({
        instant: addMilliseconds({
          instant: now(),
          milliseconds: -this.sentRetentionMs,
        }),
      }),
    });
  }
}
