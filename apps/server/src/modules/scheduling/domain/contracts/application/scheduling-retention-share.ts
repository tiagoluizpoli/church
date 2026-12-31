import type { OutboxRepository } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { SchedulingRetentionRepository } from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-retention.repository';

export interface SchedulingRetentionShareDependencies {
  repository: SchedulingRetentionRepository;
  /** Step 15: the notifications package's "these kinds, this Church". */
  outboxRepository: Pick<
    OutboxRepository,
    'deleteNotificationsOfKinds' | 'countNotificationsOfKinds'
  >;
}
