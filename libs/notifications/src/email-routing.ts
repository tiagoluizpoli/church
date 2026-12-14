import type { DeliverableEmail, EmailRouting } from '@lunalabs/email';
import type { EmailRoutingForInput } from './email-routing.types';

/** An outbox row's frozen mode and confirmations; each new confirmation
 * commits on its own, so a later failure cannot lose it. */
export function emailRoutingFor<TTx, TEmail extends DeliverableEmail>({
  id,
  delivery,
  outboxRepository,
  unitOfWork,
}: EmailRoutingForInput<TTx, TEmail>): EmailRouting {
  return {
    frozenMode: delivery.frozenMode,
    confirmed: delivery.confirmedDestinations,
    confirm: ({ destination }) =>
      unitOfWork.run((tx) =>
        outboxRepository.recordEmailDestinationConfirmed({
          id,
          destination,
          tx,
        }),
      ),
  };
}
