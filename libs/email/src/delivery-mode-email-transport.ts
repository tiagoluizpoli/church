import type {
  DeliveryModeEmailTransportInput,
  DestinationFailure,
  DestinationsForInput,
} from './delivery-mode-email-transport.types';
import { EmailSendError } from './email-send-error';
import type {
  DeliverableEmail,
  DeliverEmailInput,
  EmailDestination,
  EmailRouting,
  EmailTransport,
  SendEmailResult,
} from './email-transport';
import type { RuntimeConfigurationRepository } from './runtime-configuration.repository';

const DESTINATIONS_BY_MODE: Record<string, EmailDestination[]> = {
  mailpit: ['mailpit'],
  resend: ['resend'],
  both: ['mailpit', 'resend'],
};
const SAFE_DESTINATIONS: EmailDestination[] = ['mailpit'];

/**
 * Development/staging delivery: routes each email to Mailpit, Resend or both
 * by the operator's `email_delivery_mode` as it was when the email was
 * created. A missing or invalid mode routes to Mailpit only, so an unset or
 * mistyped value never reaches real recipients. Each destination confirms on
 * its own; a retry sends only to those that have not.
 */
export class DeliveryModeEmailTransport<
  TEmail extends DeliverableEmail = DeliverableEmail,
> implements EmailTransport<TEmail>
{
  private readonly transports: Record<EmailDestination, EmailTransport<TEmail>>;
  private readonly runtimeConfiguration: RuntimeConfigurationRepository;

  constructor({
    mailpit,
    resend,
    runtimeConfiguration,
  }: DeliveryModeEmailTransportInput<TEmail>) {
    this.transports = { mailpit, resend };
    this.runtimeConfiguration = runtimeConfiguration;
  }

  async deliver({
    email,
    idempotencyKey,
    routing,
  }: DeliverEmailInput<TEmail>): Promise<SendEmailResult> {
    // A direct email has no stored routing: it is created now, so it reads
    // the mode now; a database failure rejects.
    const route: EmailRouting = routing ?? {
      frozenMode: await this.runtimeConfiguration.findEmailDeliveryMode(),
      confirmed: [],
      confirm: async () => {},
    };
    const destinations = destinationsFor({ frozenMode: route.frozenMode });
    const failures: DestinationFailure[] = [];
    let providerMessageId: string | undefined;
    for (const destination of destinations) {
      if (route.confirmed.includes(destination)) continue;
      try {
        const result = await this.transports[destination].deliver({
          email,
          idempotencyKey,
        });
        providerMessageId = result.providerMessageId ?? providerMessageId;
      } catch (error) {
        if (!(error instanceof EmailSendError)) throw error;
        failures.push({ destination, error });
        continue;
      }
      await route.confirm({ destination });
    }
    if (failures.length > 0) {
      throw new EmailSendError({
        message: failures
          .map(({ destination, error }) => `${destination}: ${error.message}`)
          .join('; '),
        retryable: failures.every(({ error }) => error.retryable),
      });
    }
    return { providerMessageId };
  }
}

function destinationsFor({
  frozenMode,
}: DestinationsForInput): EmailDestination[] {
  if (
    typeof frozenMode === 'string' &&
    Object.hasOwn(DESTINATIONS_BY_MODE, frozenMode)
  ) {
    return DESTINATIONS_BY_MODE[frozenMode] ?? SAFE_DESTINATIONS;
  }
  // Never echo the value: it is free-form operator input.
  console.warn(
    '[Email] email_delivery_mode is missing or not one of "mailpit", "resend", "both"; delivering to Mailpit only',
  );
  return SAFE_DESTINATIONS;
}
