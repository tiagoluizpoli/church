import type { AppConfig } from '@church/app-config';
import { EmailSendError, type EmailTransport } from '@lunalabs/email';
import {
  addMilliseconds,
  type Instant,
  millisecondsBetween,
  now,
  nowAsDate,
  toDate,
} from '@lunalabs/time';
import type { ChurchNotifier } from '../domain/contracts/application/church-notifier';
import type {
  DbOutboxDrainerDependencies,
  DeliverEmailInput,
  DrainOnceInput,
  DrainOnceResult,
  EmailIdempotencyKeyForInput,
  FailTerminallyInput,
  IOutboxDrainer,
  MarkSentInput,
  OutboxKindRegistry,
  PrepareAndDeliverInput,
  ProcessEmailMessageInput,
  ProcessNotificationMessageInput,
  ProcessOneInput,
  PruneSentInput,
  ReportFailureInput,
  RetryOrFailInput,
  SkipDeliveryInput,
} from '../domain/contracts/application/outbox-drainer';
import type { PreparedEmail } from '../domain/contracts/infrastructure/email-sender';
import type { ErrorReporter } from '../domain/contracts/infrastructure/error-reporter';
import type {
  ChannelOutcomes,
  OutboxRepository,
} from '../domain/contracts/infrastructure/outbox.repository';
import type { Tracing } from '../domain/contracts/infrastructure/tracing';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import type { NotificationDeliveryData } from '../domain/notification-kinds';
import {
  hasExhaustedRetries,
  nextRetryAt,
} from '../domain/services/notifications/outbox-retry-policy';
import { CHURCH_SINK_NAMES } from './church-notifier';
import { emailRoutingFor } from './email-routing';

/** Sent-row pruning runs hourly, not on every poll: its delete scans the sent history. */
const PRUNE_SENT_INTERVAL_MS = 60 * 60 * 1000;

/** The tracker sees the row id and kind; the reason may quote an email. */
class OutboxDeliveryFailedError extends Error {
  override name = 'OutboxDeliveryFailedError';
}

export class DbOutboxDrainer implements IOutboxDrainer {
  private readonly outboxRepository: OutboxRepository;
  private readonly kinds: OutboxKindRegistry;
  private readonly emailTransport: EmailTransport<PreparedEmail>;
  private readonly notifier: ChurchNotifier;
  private readonly unitOfWork: UnitOfWork;
  private readonly errorReporter: ErrorReporter;
  private readonly tracing: Tracing;
  private readonly outboxPolicy: AppConfig['outbox'];
  private readonly emailIdempotencyRetentionMs: number;
  private lastPrunedAt: Instant | undefined;

  constructor({
    outboxRepository,
    kinds,
    emailTransport,
    notifier,
    unitOfWork,
    config,
    errorReporter,
    tracing,
  }: DbOutboxDrainerDependencies) {
    this.errorReporter = errorReporter;
    this.tracing = tracing;
    this.outboxRepository = outboxRepository;
    this.kinds = kinds;
    this.emailTransport = emailTransport;
    this.notifier = notifier;
    this.unitOfWork = unitOfWork;
    const { outbox } = config;
    this.outboxPolicy = outbox;
    this.emailIdempotencyRetentionMs = outbox.emailIdempotencyRetentionMs;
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

    await this.pruneSent({ at: claimedAt });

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

  private async pruneSent({ at }: PruneSentInput): Promise<void> {
    if (
      this.lastPrunedAt &&
      millisecondsBetween({ start: this.lastPrunedAt, end: at }) <
        PRUNE_SENT_INTERVAL_MS
    ) {
      return;
    }
    this.lastPrunedAt = at;
    await this.outboxRepository.deleteSentBefore({
      sentBefore: toDate({
        instant: addMilliseconds({
          instant: at,
          milliseconds: -this.outboxPolicy.sentRetentionMs,
        }),
      }),
    });
  }

  /**
   * One message never aborts the batch. An unexpected error (a read before
   * the send, bookkeeping after it) is retried like a retryable send: only a
   * provider refusal or an exhausted attempt cap fails the row for good.
   */
  private async processIsolated({
    message,
  }: ProcessOneInput): Promise<'sent' | 'failed'> {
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
  }: ProcessOneInput): Promise<'sent' | 'failed'> {
    if (message.kind === 'notification') {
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
  }: ProcessEmailMessageInput): Promise<'sent' | 'failed'> {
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
  }: ProcessNotificationMessageInput): Promise<'sent' | 'failed'> {
    const { to, kind, data } = message.payload;
    const handler = this.kinds.notificationKind({ kind });
    if (!handler) {
      await this.failTerminally({
        message,
        reason: `Unregistered notification kind "${kind}"`,
      });
      return 'failed';
    }
    const request = handler.dataSchema.safeParse(data);
    if (!request.success) {
      await this.failTerminally({
        message,
        reason: `Invalid data for notification kind "${kind}"`,
      });
      return 'failed';
    }
    let facts = message.payload.facts;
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
      // Loaded by this kind's own handler, so they are this kind's facts.
      facts = loaded.facts as NotificationDeliveryData;
      const frozenFacts = facts;
      // Every retry re-renders from these, never from live scheduling objects.
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.recordDeliveryFacts({
          id: message.id,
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
      this.reportFailure({ message });
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.markFailed({
          id: message.id,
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
      return 'failed';
    }
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
        sentAt: nowAsDate(),
        channelOutcomes,
        tx,
      }),
    );
    return 'sent';
  }

  /** Settles every unsettled sink as skipped: nothing can be rendered. */
  private async skipDelivery({
    message,
    why,
  }: SkipDeliveryInput): Promise<void> {
    console.warn(
      `[Outbox] notification ${message.id} (${message.payload.kind}) skipped: ${why}`,
    );
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
        sentAt: nowAsDate(),
        channelOutcomes: {
          [CHURCH_SINK_NAMES.email]: 'skipped',
          [CHURCH_SINK_NAMES.inbox]: 'skipped',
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
  }: PrepareAndDeliverInput): Promise<'sent' | 'failed'> {
    const delivery = await this.unitOfWork.run((tx) =>
      this.outboxRepository.recordEmailPrepared({
        id: message.id,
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
  }: DeliverEmailInput): Promise<'sent' | 'failed'> {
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

  private async markSent({ message }: MarkSentInput): Promise<void> {
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markSent({
        id: message.id,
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
  }: RetryOrFailInput): Promise<void> {
    const attempts = message.attempts + 1;
    if (
      retryable &&
      !hasExhaustedRetries({ attempts, policy: this.outboxPolicy })
    ) {
      const retryAt = nextRetryAt({ attempts, policy: this.outboxPolicy });
      await this.unitOfWork.run((tx) =>
        this.outboxRepository.markFailed({
          id: message.id,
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
   */
  private reportFailure({ message }: ReportFailureInput): void {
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
  }: FailTerminallyInput): Promise<void> {
    this.reportFailure({ message });
    await this.unitOfWork.run((tx) =>
      this.outboxRepository.markFailed({
        id: message.id,
        lastError: reason,
        attempts,
        status: 'failed',
        tx,
      }),
    );
  }
}

/** One key per outbox row: every replay of the row reuses it. */
function emailIdempotencyKeyFor({
  message,
}: EmailIdempotencyKeyForInput): string {
  return `outbox-message/${message.id}`;
}
