import type {
  DeliverableEmail,
  DeliverEmailInput,
  EmailTransport,
  SendEmailResult,
} from './email-transport';

/**
 * Records what would have been sent instead of dispatching mail, for tests
 * and local runs. Like the provider, a repeated idempotency key is
 * deduplicated: it records nothing new, so a replay is observable as one
 * captured email.
 */
export class CaptureEmailTransport<
  TEmail extends DeliverableEmail = DeliverableEmail,
> implements EmailTransport<TEmail>
{
  readonly delivered: TEmail[] = [];
  private readonly seenKeys = new Set<string>();

  async deliver({
    email,
    idempotencyKey,
  }: DeliverEmailInput<TEmail>): Promise<SendEmailResult> {
    if (idempotencyKey !== undefined) {
      if (this.seenKeys.has(idempotencyKey)) return {};
      this.seenKeys.add(idempotencyKey);
    }
    this.delivered.push(email);
    return {};
  }
}
