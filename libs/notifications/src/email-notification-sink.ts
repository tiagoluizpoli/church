import { type DeliverableEmail, EmailSendError } from '@lunalabs/email';
import { millisecondsBetween, now } from '@lunalabs/time';
import type {
  EmailNotificationSinkDependencies,
  EmailRecipientAddress,
  IEmailNotificationSink,
  NotificationEmailSender,
  PrepareInput,
} from './email-notification-sink.types';
import { emailRoutingFor } from './email-routing';
import type { SinkDeliverInput, SinkOutcome } from './notifier.types';
import type { UnitOfWork } from './observability';
import type { OutboxEmailDelivery } from './outbox.repository';

/**
 * Delivers through the prepared-request boundary: the request,
 * the delivery-derived key and the first-attempt Instant are persisted before
 * the first provider call and resent unchanged; a confirmed receipt
 * suppresses any replay.
 */
export class EmailNotificationSink<
  TTx,
  TRecipient,
  TContent,
  TLocale,
  TEmail extends DeliverableEmail,
> implements IEmailNotificationSink<TRecipient, TContent, TLocale>
{
  private readonly emailSender: NotificationEmailSender<
    TContent,
    TLocale,
    TEmail
  >;
  private readonly outboxRepository: EmailNotificationSinkDependencies<
    TTx,
    TContent,
    TLocale,
    TEmail
  >['outboxRepository'];
  private readonly unitOfWork: UnitOfWork<TTx>;
  private readonly emailIdempotencyRetentionMs: number;

  constructor({
    emailSender,
    outboxRepository,
    unitOfWork,
    emailIdempotencyRetentionMs,
  }: EmailNotificationSinkDependencies<TTx, TContent, TLocale, TEmail>) {
    this.emailSender = emailSender;
    this.outboxRepository = outboxRepository;
    this.unitOfWork = unitOfWork;
    this.emailIdempotencyRetentionMs = emailIdempotencyRetentionMs;
  }

  async deliver({
    address,
    deliveryId,
    claimToken,
    render,
  }: SinkDeliverInput<
    TRecipient,
    EmailRecipientAddress<TLocale>,
    TContent
  >): Promise<SinkOutcome> {
    const saved = await this.outboxRepository.findEmailDelivery({
      id: deliveryId,
    });
    if (saved?.deliveredAt) return { status: 'delivered' };
    if (
      saved &&
      millisecondsBetween({ start: saved.firstAttemptAt, end: now() }) >=
        this.emailIdempotencyRetentionMs
    ) {
      // The provider may have forgotten the key, and a new key would not
      // deduplicate either: an unconfirmed attempt this old is never resent.
      return {
        status: 'terminal',
        reason: 'Email idempotency retention elapsed since the first attempt',
      };
    }
    const delivery =
      saved ??
      (await this.prepare({
        deliveryId,
        claimToken,
        payload: render(),
        address,
      }));
    try {
      const result = await this.emailSender.deliver({
        email: delivery.email,
        idempotencyKey: delivery.idempotencyKey,
        routing: emailRoutingFor({
          id: deliveryId,
          delivery,
          outboxRepository: this.outboxRepository,
          unitOfWork: this.unitOfWork,
        }),
      });
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.recordEmailDelivered({
          id: deliveryId,
          providerMessageId: result.providerMessageId,
          deliveredAt: now(),
          tx,
        }),
      );
      return { status: 'delivered' };
    } catch (error) {
      if (!(error instanceof EmailSendError)) throw error;
      return {
        status: error.retryable ? 'retryable' : 'terminal',
        reason: error.message,
      };
    }
  }

  private async prepare({
    deliveryId,
    claimToken,
    payload,
    address,
  }: PrepareInput<TContent, TLocale>): Promise<OutboxEmailDelivery<TEmail>> {
    return this.unitOfWork.run((tx) =>
      this.outboxRepository.recordEmailPrepared({
        id: deliveryId,
        claimToken,
        email: this.emailSender.prepare({ payload, locale: address.locale }),
        idempotencyKey: `outbox-message/${deliveryId}`,
        firstAttemptAt: now(),
        tx,
      }),
    );
  }
}
