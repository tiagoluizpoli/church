import type { EmailSendError } from './email-send-error';
import type {
  DeliverableEmail,
  EmailDestination,
  EmailTransport,
} from './email-transport';
import type { RuntimeConfigurationRepository } from './runtime-configuration.repository';

export interface DeliveryModeEmailTransportInput<
  TEmail extends DeliverableEmail = DeliverableEmail,
> {
  mailpit: EmailTransport<TEmail>;
  resend: EmailTransport<TEmail>;
  runtimeConfiguration: RuntimeConfigurationRepository;
}

export interface DestinationsForInput {
  frozenMode: unknown;
}

export interface DestinationFailure {
  destination: EmailDestination;
  error: EmailSendError;
}
