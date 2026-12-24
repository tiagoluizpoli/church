import {
  type DeliverableEmail,
  EmailSendError,
  type EmailTransport,
} from '@lunalabs/email';
import {
  addMilliseconds,
  millisecondsBetween,
  now,
  nowAsDate,
  toDate,
} from '@lunalabs/time';
import { hasExhaustedRetries, nextRetryAt } from '@lunalabs/timed-work';
import { emailRoutingFor } from './email-routing';
import { SINK_NAMES } from './notifier';
import type { INotifier } from './notifier.types';
import type { ErrorReporter, TraceReader, UnitOfWork } from './observability';
import {
  type ChannelOutcomes,
  type EmailOutboxMessage,
  NOTIFICATION_MESSAGE_KIND,
  type NotificationOutboxMessage,
  type OutboxMessage,
  type OutboxRepository,
} from './outbox.repository';
import type {
  DeliverEmailInput,
  DrainOnceInput,
  DrainOnceResult,
  EmailIdempotencyKeyForInput,
  FailTerminallyInput,
  IOutboxDrainer,
  MarkSentInput,
  OutboxDeliveryPolicy,
  OutboxDrainerDependencies,
  PrepareAndDeliverInput,
  ProcessEmailMessageInput,
  ProcessNotificationMessageInput,
  ProcessOneInput,
  ReportFailureInput,
  RetryOrFailInput,
  SettleGoneEmailMessageInput,
  SkipDeliveryInput,
} from './outbox-drainer.types';
import type { OutboxKindLookup } from './outbox-kinds';

/** The tracker sees the row id and kind; the reason may quote an email. */
class OutboxDeliveryFailedError extends Error {
  override name = 'OutboxDeliveryFailedError';
}

type Message<TRecipient, TEmail extends DeliverableEmail> = OutboxMessage<
  TRecipient,
  TEmail
>;

/** A row of the notification kind; every other kind is a direct email message. */
function isNotificationMessage<TRecipient, TEmail extends DeliverableEmail>(
  message: Message<TRecipient, TEmail>,
): message is NotificationOutboxMessage<TRecipient, TEmail> {
  return message.kind === NOTIFICATION_MESSAGE_KIND;
}

/**
 * Delivers the outbox: each claimed row goes to its kind's handler (a direct
 * email message) or to every sink (a Notification), with retries and a
 * processing lease. Pruning sent history is the `outbox.prune-sent` timed job.
 */
export class OutboxDrainer<
  TTx = unknown,
  TRecipient = unknown,
  TEmail extends DeliverableEmail = DeliverableEmail,
> implements IOutboxDrainer
{
  private readonly outboxRepository: OutboxRepository<
    TTx,
    Message<TRecipient, TEmail>,
    TEmail
  >;
  private readonly kinds: OutboxKindLookup<
    TRecipient,
    Message<TRecipient, TEmail>,
    TEmail,
    TTx
  >;
  private readonly emailTransport: EmailTransport<TEmail>;
  private readonly notifier: INotifier<TRecipient, string, unknown>;
  private readonly unitOfWork: UnitOfWork<TTx>;
  private readonly errorReporter: ErrorReporter;
  private readonly tracing: TraceReader;
  private readonly outboxPolicy: OutboxDeliveryPolicy;
  private readonly emailIdempotencyRetentionMs: number;

  constructor({
    outboxRepository,
    kinds,
    emailTransport,
    notifier,
    unitOfWork,
    policy,
    errorReporter,
    tracing,
  }: OutboxDrainerDependencies<TTx, TRecipient, TEmail>) {
    this.errorReporter = errorReporter;
    this.tracing = tracing;
    this.outboxRepository = outboxRepository;
    this.kinds = kinds;
    this.emailTransport = emailTransport;
    this.notifier = notifier;
    this.unitOfWork = unitOfWork;
    this.outboxPolicy = policy;
    this.emailIdempotencyRetentionMs = policy.emailIdempotencyRetentionMs;
  }

  async drainOnce(input: DrainOnceInput): Promise<DrainOnceResult> {
    const { limit } = input;
    const claimedAt = now();
    const claimed = await this.unitOfWork.run((tx) =>
      this.outboxRepository.claimPending({
        limit,
        now: toDate({ instant: claimedAt }),
        staleBefore: toDate({
          instant: addMilliseconds({
            instant: claimedAt,
            milliseconds: -this.outboxPolicy.processingLeaseMs,
          }),
        }),
        tx,
      }),
    );

    let sent = 0;
    let failed = 0;
    for (const message of claimed) {
      // One span per delivery, so its SQL nests under it in the trace.
      const outcome = await this.tracing.inSpan({
        name: 'outbox.delivery',
        run: () => this.processIsolated({ message }),
      });
      if (outcome === 'sent') sent += 1;
      else failed += 1;
    }

    return { claimed: claimed.length, sent, failed };
  }

  /**
   * One message never aborts the batch. An unexpected error (a read before
   * the send, bookkeeping after it) is retried like a retryable send: only a
   * provider refusal or an exhausted attempt cap fails the row for good.
   */
  private async processIsolated({
    message,
  }: ProcessOneInput<Message<TRecipient, TEmail>>): Promise<'sent' | 'failed'> {
    try {
      // A reclaimed row that keeps stranding is a poison message.
      if (
        hasExhaustedRetries({
          attempts: message.attempts,
          policy: this.outboxPolicy,
        })
      ) {
        await this.failTerminally({
          message,
          reason: 'Processing lease expired too many times',
        });
        return 'failed';
      }
      return await this.processOne({ message });
    } catch (error) {
      // Name only: a raw message can echo recipient data.
      const reason = error instanceof Error ? error.name : 'UnknownError';
      try {
        await this.retryOrFail({ message, reason, retryable: true });
      } catch {
        // Bookkeeping is down too: the row stays processing and the lease reclaims it.
      }
      return 'failed';
    }
  }

  private async processOne({
    message,
  }: ProcessOneInput<Message<TRecipient, TEmail>>): Promise<'sent' | 'failed'> {
    if (isNotificationMessage(message)) {
      return this.processNotificationMessage({ message });
    }
    return this.processEmailMessage({ message });
  }

  /**
   * A direct email message (an invitation): its handler reads the subject
   * before every attempt and fixes the email before the first one.
   */
  private async processEmailMessage({
    message,
  }: ProcessEmailMessageInput<TEmail>): Promise<'sent' | 'failed'> {
    const handler = this.kinds.emailMessageKind({ kind: message.kind });
    if (!handler) {
      await this.failTerminally({
        message,
        reason: `Unregistered outbox message kind "${message.kind}"`,
      });
      return 'failed';
    }
    const subject = await handler.load({ message });
    if (subject.status === 'refused') {
      await this.failTerminally({ message, reason: subject.reason });
      return 'failed';
    }
    if (subject.status === 'gone') {
      await this.settleGoneEmail({ message, subject });
      return 'sent';
    }
    if (message.emailDelivery) {
      return this.deliverEmail({ message, delivery: message.emailDelivery });
    }
    const prepared = await subject.prepare();
    if (prepared.status === 'refused') {
      await this.failTerminally({ message, reason: prepared.reason });
      return 'failed';
    }
    return this.prepareAndDeliver({ message, email: prepared.email });
  }

  /**
   * Hands one recipient's Notification to every unsettled sink, then settles
   * the row: all delivered/skipped completes it; a retryable sink retries the
   * whole row (settled sinks are not attempted again); a terminal sink fails
   * it without undoing another sink's delivery.
   */
  private async processNotificationMessage({
    message,
  }: ProcessNotificationMessageInput<TRecipient, TEmail>): Promise<
    'sent' | 'failed'
  > {
    const { to, kind, data } = message.payload;
    const handler = this.kinds.notificationKind({ kind });
    if (!handler) {
      await this.failTerminally({
        message,
        reason: `Unregistered notification kind "${kind}"`,
      });
      return 'failed';
    }
    const isWanted = (await handler.isStillWanted?.({ to })) ?? true;
    if (!isWanted) {
      await this.skipDelivery({ message, why: 'it is no longer wanted' });
      return 'sent';
    }
    const request = handler.dataSchema.safeParse(data);
    if (!request.success) {
      await this.failTerminally({
        message,
        reason: `Invalid data for notification kind "${kind}"`,
      });
      return 'failed';
    }
    let facts = handler.rereadsFacts ? undefined : message.payload.facts;
    // A saved email replays as stored; only an unprepared row renders from facts.
    if (
      facts &&
      !message.emailDelivery &&
      !handler.factsSchema.safeParse(facts).success
    ) {
      // Frozen before a required fact existed: never render a guess.
      await this.skipDelivery({
        message,
        why: 'its frozen facts predate a required field',
      });
      return 'sent';
    }
    if (!facts) {
      const loaded = await handler.loadFacts({ to, data: request.data });
      if (loaded.status === 'refused') {
        await this.failTerminally({ message, reason: loaded.reason });
        return 'failed';
      }
      if (loaded.status === 'gone') {
        // The change is gone before anything was delivered: nothing to render.
        await this.skipDelivery({
          message,
          why: 'its context no longer exists',
        });
        return 'sent';
      }
      facts = loaded.facts;
      const frozenFacts = facts;
      // Every retry re-renders from these, unless the kind reads them again.
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.recordDeliveryFacts({
          id: message.id,
          claimToken: message.claimToken,
          facts: frozenFacts,
          tx,
        }),
      );
    }

    const { outcomes } = await this.notifier.send({
      to,
      kind,
      data: facts,
      deliveryId: message.id,
      claimToken: message.claimToken,
      settledSinks: Object.keys(message.channelOutcomes),
    });

    const channelOutcomes: ChannelOutcomes = { ...message.channelOutcomes };
    const retryable: string[] = [];
    const failures: string[] = [];
    for (const [sink, outcome] of Object.entries(outcomes)) {
      if (outcome.status === 'delivered') channelOutcomes[sink] = 'delivered';
      else if (outcome.status === 'skipped') channelOutcomes[sink] = 'skipped';
      else {
        failures.push(`${sink}: ${outcome.reason}`);
        if (outcome.status === 'retryable') retryable.push(sink);
        else channelOutcomes[sink] = 'failed';
      }
    }

    const attempts = message.attempts + 1;
    if (
      retryable.length > 0 &&
      !hasExhaustedRetries({ attempts, policy: this.outboxPolicy })
    ) {
      const retryAt = nextRetryAt({ attempts, policy: this.outboxPolicy });
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.markFailed({
          id: message.id,
          claimToken: message.claimToken,
          lastError: failures.join('; '),
          attempts,
          status: 'pending',
          scheduledFor: toDate({ instant: retryAt }),
          channelOutcomes,
          tx,
        }),
      );
      return 'failed';
    }
    for (const sink of retryable) channelOutcomes[sink] = 'failed';

    if (Object.values(channelOutcomes).includes('failed')) {
      const isSettled = await this.unitOfWork.run((tx) =>
        this.outboxRepository.markFailed({
          id: message.id,
          claimToken: message.claimToken,
          lastError:
            failures.length > 0
              ? failures.join('; ')
              : (message.lastError ?? ''),
          attempts,
          status: 'failed',
          channelOutcomes,
          tx,
        }),
      );
      if (isSettled) this.reportFailure({ message });
      return 'failed';
    }
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
        claimToken: message.claimToken,
        sentAt: nowAsDate(),
        channelOutcomes,
        tx,
      }),
    );
    return 'sent';
  }

  /**
   * Settles a direct email unsent, and writes what replaces it in the same
   * transaction: a crash between the two leaves neither.
   */
  private async settleGoneEmail({
    message,
    subject,
  }: SettleGoneEmailMessageInput<
    EmailOutboxMessage<TEmail>,
    TTx
  >): Promise<void> {
    console.warn(
      `[Outbox] email ${message.id} (${message.kind}) skipped: it is no longer wanted`,
    );
    const wasDelivered = message.emailDelivery?.deliveredAt !== undefined;
    await this.unitOfWork.run(async (tx) => {
      const isSettled = await this.outboxRepository.markSent({
        id: message.id,
        claimToken: message.claimToken,
        providerMessageId: message.providerMessageId,
        sentAt: nowAsDate(),
        tx,
      });
      if (isSettled && !wasDelivered) await subject.settle?.({ tx });
    });
  }

  /** Settles every unsettled sink as skipped: nothing can be rendered, or nobody wants it. */
  private async skipDelivery({
    message,
    why,
  }: SkipDeliveryInput<
    NotificationOutboxMessage<TRecipient, TEmail>
  >): Promise<void> {
    console.warn(
      `[Outbox] notification ${message.id} (${message.payload.kind}) skipped: ${why}`,
    );
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
        claimToken: message.claimToken,
        sentAt: nowAsDate(),
        channelOutcomes: {
          [SINK_NAMES.email]: 'skipped',
          [SINK_NAMES.inbox]: 'skipped',
          ...message.channelOutcomes,
        },
        tx,
      }),
    );
  }

  /**
   * Fixes the email before its first attempt: the prepared request, the
   * row-derived key and the first-attempt Instant commit in their own short
   * transaction, so every later attempt resends exactly this.
   */
  private async prepareAndDeliver({
    message,
    email,
  }: PrepareAndDeliverInput<Message<TRecipient, TEmail>, TEmail>): Promise<
    'sent' | 'failed'
  > {
    const delivery = await this.unitOfWork.run((tx) =>
      this.outboxRepository.recordEmailPrepared({
        id: message.id,
        claimToken: message.claimToken,
        email,
        idempotencyKey: emailIdempotencyKeyFor({ message }),
        firstAttemptAt: now(),
        tx,
      }),
    );
    return this.deliverEmail({ message, delivery });
  }

  /** The network call runs outside any transaction; only the bookkeeping
   * around it opens one. */
  private async deliverEmail({
    message,
    delivery,
  }: DeliverEmailInput<Message<TRecipient, TEmail>, TEmail>): Promise<
    'sent' | 'failed'
  > {
    if (delivery.deliveredAt) {
      await this.markSent({ message });
      return 'sent';
    }
    const age = millisecondsBetween({
      start: delivery.firstAttemptAt,
      end: now(),
    });
    // A key the provider may have forgotten no longer deduplicates, and a
    // fresh key would too: an unconfirmed attempt this old is never resent.
    if (age >= this.emailIdempotencyRetentionMs) {
      await this.failTerminally({
        message,
        reason: 'Email idempotency retention elapsed since the first attempt',
      });
      return 'failed';
    }
    try {
      const result = await this.emailTransport.deliver({
        email: delivery.email,
        idempotencyKey: delivery.idempotencyKey,
        routing: emailRoutingFor({
          id: message.id,
          delivery,
          outboxRepository: this.outboxRepository,
          unitOfWork: this.unitOfWork,
        }),
      });
      await this.unitOfWork.run(async (tx) => {
        await this.outboxRepository.recordEmailDelivered({
          id: message.id,
          providerMessageId: result.providerMessageId,
          deliveredAt: now(),
          tx,
        });
        await this.outboxRepository.markSent({
          id: message.id,
          claimToken: message.claimToken,
          providerMessageId: result.providerMessageId,
          sentAt: nowAsDate(),
          tx,
        });
      });
      return 'sent';
    } catch (error) {
      if (!(error instanceof EmailSendError)) throw error;
      // The code, not the message: provider text can echo the recipient.
      await this.retryOrFail({
        message,
        reason: error.code,
        retryable: error.retryable,
      });
      return 'failed';
    }
  }

  private async markSent({
    message,
  }: MarkSentInput<Message<TRecipient, TEmail>>): Promise<void> {
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
        claimToken: message.claimToken,
        providerMessageId: message.providerMessageId,
        sentAt: nowAsDate(),
        tx,
      }),
    );
  }

  private async retryOrFail({
    message,
    reason,
    retryable,
  }: RetryOrFailInput<Message<TRecipient, TEmail>>): Promise<void> {
    const attempts = message.attempts + 1;
    if (
      retryable &&
      !hasExhaustedRetries({ attempts, policy: this.outboxPolicy })
    ) {
      const retryAt = nextRetryAt({ attempts, policy: this.outboxPolicy });
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.markFailed({
          id: message.id,
          claimToken: message.claimToken,
          lastError: reason,
          attempts,
          status: 'pending',
          scheduledFor: toDate({ instant: retryAt }),
          tx,
        }),
      );
      return;
    }
    await this.failTerminally({
      message,
      reason,
      attempts,
    });
  }

  /**
   * A message that will never be delivered: the maintainer must notice.
   * Terminal failures only; a retry is expected noise, a dead letter is not.
   * Nor is a row this claim lost: deleted on purpose, or handed back to be sent.
   */
  private reportFailure({
    message,
  }: ReportFailureInput<Message<TRecipient, TEmail>>): void {
    // Runs inside the outbox.delivery span.
    const traceId = this.tracing.activeTraceId();
    this.errorReporter.report({
      error: new OutboxDeliveryFailedError(),
      traceId,
      tags: {
        // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
        outbox_message_id: message.id,
        // biome-ignore lint/style/useNamingConvention: tracker tags are snake_case
        outbox_kind: message.kind,
      },
    });
  }

  private async failTerminally({
    message,
    reason,
    attempts = message.attempts,
  }: FailTerminallyInput<Message<TRecipient, TEmail>>): Promise<void> {
    const isSettled = await this.unitOfWork.run((tx) =>
      this.outboxRepository.markFailed({
        id: message.id,
        claimToken: message.claimToken,
        lastError: reason,
        attempts,
        status: 'failed',
        tx,
      }),
    );
    if (isSettled) this.reportFailure({ message });
  }
}

/** One key per outbox row: every replay of the row reuses it. */
function emailIdempotencyKeyFor({
  message,
}: EmailIdempotencyKeyForInput): string {
  return `outbox-message/${message.id}`;
}
