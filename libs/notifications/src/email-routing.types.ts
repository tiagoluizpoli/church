import type { DeliverableEmail } from '@lunalabs/email';
import type { UnitOfWork } from './observability';
import type {
  OutboxEmailDelivery,
  OutboxRepository,
} from './outbox.repository';

export interface EmailRoutingForInput<TTx, TEmail extends DeliverableEmail> {
  id: string;
  delivery: OutboxEmailDelivery<TEmail>;
  outboxRepository: Pick<
    OutboxRepository<TTx, never, TEmail>,
    'recordEmailDestinationConfirmed'
  >;
  unitOfWork: UnitOfWork<TTx>;
}
