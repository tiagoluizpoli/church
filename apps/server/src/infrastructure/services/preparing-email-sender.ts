import type { EmailTransport, SendEmailResult } from '@lunalabs/email';
import type {
  EmailPreparer,
  EmailSender,
  PreparedEmail,
  PreparedEmailDelivery,
  PrepareEmailInput,
  PreparingEmailSenderInput,
  SendEmailInput,
} from '../../domain/contracts/infrastructure/email-sender';

/** A preparer and a transport behind one sender. */
export class PreparingEmailSender implements EmailSender {
  readonly preparer: EmailPreparer;
  readonly transport: EmailTransport<PreparedEmail>;

  constructor({ preparer, transport }: PreparingEmailSenderInput) {
    this.preparer = preparer;
    this.transport = transport;
  }

  prepare(input: PrepareEmailInput): PreparedEmail {
    return this.preparer.prepare(input);
  }

  async send({ payload, locale }: SendEmailInput): Promise<SendEmailResult> {
    const email = this.prepare({ payload, locale });
    return this.deliver({ email });
  }

  deliver(input: PreparedEmailDelivery): Promise<SendEmailResult> {
    return this.transport.deliver(input);
  }
}
