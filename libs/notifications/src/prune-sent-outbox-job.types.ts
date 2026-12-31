import type { DeliverableEmail } from '@lunalabs/email';
import type { OutboxMessage, OutboxRepository } from './outbox.repository';

/** The two outbox calls the clean-up makes. */
export type SettledOutboxRows = Pick<
  OutboxRepository<
    unknown,
    OutboxMessage<unknown, DeliverableEmail>,
    DeliverableEmail
  >,
  'deleteSentBefore' | 'emptyFailedBefore'
>;

export interface PruneSentOutboxPolicy {
  /** How long a sent row is kept. */
  sentRetentionMs: number;
  /** How often the clean-up runs. */
  sentPruneIntervalMs: number;
  /** How long after its last try a failed row keeps its content. */
  failedRetentionMs: number;
  /** How many failed rows one run empties. */
  failedBatchSize: number;
}

export interface PruneSentOutboxJobDependencies {
  outboxRepository: SettledOutboxRows;
  policy: PruneSentOutboxPolicy;
}
