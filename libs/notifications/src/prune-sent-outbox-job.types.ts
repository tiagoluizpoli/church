import type { DeliverableEmail } from '@lunalabs/email';
import type { OutboxMessage, OutboxRepository } from './outbox.repository';

/** The one outbox call the clean-up makes. */
export type SentOutboxRows = Pick<
  OutboxRepository<
    unknown,
    OutboxMessage<unknown, DeliverableEmail>,
    DeliverableEmail
  >,
  'deleteSentBefore'
>;

export interface PruneSentOutboxPolicy {
  /** How long a sent row is kept. */
  sentRetentionMs: number;
  /** How often the clean-up runs. */
  sentPruneIntervalMs: number;
}

export interface PruneSentOutboxJobDependencies {
  outboxRepository: SentOutboxRows;
  policy: PruneSentOutboxPolicy;
}
