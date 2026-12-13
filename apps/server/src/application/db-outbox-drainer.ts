import type { AppConfig } from '@church/app-config';
import { NotFoundError } from '@lunalabs/building-blocks';
import {
  addMilliseconds,
  fromDate,
  type Instant,
  millisecondsBetween,
  now,
  nowAsDate,
  toDate,
} from '@lunalabs/time';
import { MinistryId, UserId } from '../domain/branded-ids';
import type { ChurchNotifier } from '../domain/contracts/application/church-notifier';
import type {
  DbOutboxDrainerDependencies,
  DeliverEmailInput,
  DrainOnceInput,
  DrainOnceResult,
  EmailIdempotencyKeyForInput,
  FailTerminallyInput,
  IOutboxDrainer,
  LoadDeliveryFactsInput,
  LoadMinistryAddedFactsInput,
  LoadMinistryLeaderLevelChangedFactsInput,
  LoadMinistryRemovedFactsInput,
  LoadPendingInvitationFactsInput,
  LoadTransferDigestFactsInput,
  LocaleForInput,
  MarkSentInput,
  MinistryInvitationSubject,
  PrepareAndDeliverInput,
  ProcessChurchOfferMessageInput,
  ProcessInvitationMessageInput,
  ProcessNotificationMessageInput,
  ProcessOneInput,
  PruneSentInput,
  ReportFailureInput,
  RetryOrFailInput,
  SkipDeliveryInput,
} from '../domain/contracts/application/outbox-drainer';
import type { ISchedulingNotificationFacts } from '../domain/contracts/application/scheduling-notification-facts';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type {
  ChainedInvitationEmail,
  ChurchBootstrapInvitationEmail,
  EmailLocale,
  EmailSender,
} from '../domain/contracts/infrastructure/email-sender';
import type { ErrorReporter } from '../domain/contracts/infrastructure/error-reporter';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { MinistryMembershipRepository } from '../domain/contracts/infrastructure/ministry-membership.repository';
import type {
  ChannelOutcomes,
  OutboxRepository,
} from '../domain/contracts/infrastructure/outbox.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { Tracing } from '../domain/contracts/infrastructure/tracing';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import type { VolunteerTransferRepository } from '../domain/contracts/infrastructure/volunteer-transfer.repository';
import { EmailSendError } from '../domain/errors/email-send-error';
import {
  type MinistryAddedDeliveryFacts,
  type MinistryInvitationDeliveryFacts,
  type MinistryLeaderLevelChangedDeliveryFacts,
  type MinistryRemovedDeliveryFacts,
  type NotificationDeliveryData,
  type NotificationRequest,
  notificationDeliveryFactsSchemas,
  notificationRequestDataSchemas,
  type TransferDigestDeliveryFacts,
} from '../domain/notification-kinds';
import { redemptionPathFor } from '../domain/services/invitations/ministry-invitation-redemption-path';
import {
  hasExhaustedRetries,
  nextRetryAt,
} from '../domain/services/notifications/outbox-retry-policy';
import { recipientLocale } from '../domain/services/notifications/recipient-locale';
import { webLink } from '../domain/services/notifications/web-link';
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
  private readonly invitationRepository: MinistryInvitationRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly roleRepository: RoleRepository;
  private readonly membershipRepository: MinistryMembershipRepository;
  private readonly volunteerTransferRepository: VolunteerTransferRepository;
  private readonly emailSender: EmailSender;
  private readonly notifier: ChurchNotifier;
  private readonly schedulingFacts: ISchedulingNotificationFacts;
  private readonly unitOfWork: UnitOfWork;
  private readonly errorReporter: ErrorReporter;
  private readonly tracing: Tracing;
  private readonly outboxPolicy: AppConfig['outbox'];
  private readonly emailIdempotencyRetentionMs: number;
  private readonly webBaseUrl: string;
  private readonly defaultLocale: AppConfig['defaultLocale'];
  private lastPrunedAt: Instant | undefined;

  constructor({
    outboxRepository,
    invitationRepository,
    churchRepository,
    ministryRepository,
    roleRepository,
    membershipRepository,
    volunteerTransferRepository,
    emailSender,
    notifier,
    schedulingFacts,
    unitOfWork,
    config,
    webBaseUrl,
    errorReporter,
    tracing,
  }: DbOutboxDrainerDependencies) {
    this.errorReporter = errorReporter;
    this.tracing = tracing;
    this.outboxRepository = outboxRepository;
    this.invitationRepository = invitationRepository;
    this.churchRepository = churchRepository;
    this.ministryRepository = ministryRepository;
    this.roleRepository = roleRepository;
    this.membershipRepository = membershipRepository;
    this.volunteerTransferRepository = volunteerTransferRepository;
    this.emailSender = emailSender;
    this.notifier = notifier;
    this.schedulingFacts = schedulingFacts;
    this.unitOfWork = unitOfWork;
    this.webBaseUrl = webBaseUrl;
    const { outbox, defaultLocale } = config;
    this.defaultLocale = defaultLocale;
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
    switch (message.kind) {
      case 'invitation.chained':
        return this.processInvitationMessage({ message });
      case 'notification':
        return this.processNotificationMessage({ message });
      case 'invitation.church-bootstrap':
        return this.processChurchOfferMessage({ message });
    }
  }

  /**
   * T1 for an admin Church offer. Only the admin invite enqueues this kind;
   * first-admin provisioning never does, so it stays print-only. An upgraded
   * pair names its pending Ministry halves in the same email.
   */
  private async processChurchOfferMessage({
    message,
  }: ProcessChurchOfferMessageInput): Promise<'sent' | 'failed'> {
    const { churchId } = message;
    const { churchInvitationId } = message.payload;
    const offer = await this.invitationRepository.findPendingChurchOffer({
      churchId,
      churchInvitationId,
    });
    if (!offer) {
      await this.failTerminally({
        message,
        reason: 'Invitation is no longer pending',
      });
      return 'failed';
    }
    if (message.emailDelivery) {
      return this.deliverEmail({ message, delivery: message.emailDelivery });
    }

    const [church, ...halves] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      ...offer.pendingMinistryInvitationIds.map((ministryInvitationId) =>
        this.loadPendingInvitationFacts({ churchId, ministryInvitationId }),
      ),
    ]);
    // A half that closed meanwhile, or lacks its frozen inviter name, is left
    // out; the offer itself being pending is what makes this T1 worth sending.
    const ministryOffers = halves.filter((half) => half !== null);
    if (ministryOffers.length !== halves.length) {
      console.warn(
        `[Outbox] church offer ${churchInvitationId} T1 omits ${halves.length - ministryOffers.length} unavailable Ministry half(s)`,
      );
    }

    const payload: ChurchBootstrapInvitationEmail = {
      kind: message.kind,
      to: offer.email,
      churchName: church.name,
      churchLogoUrl: message.payload.churchLogoUrl,
      churchAccent: message.payload.churchAccent,
      churchLocality: message.payload.churchLocality,
      expiresAt: fromDate({ date: offer.expiresAt }),
      churchTimezone: church.timezone,
      redemptionUrl: webLink({
        baseUrl: this.webBaseUrl,
        path: `/invitations/church/${churchInvitationId}`,
      }),
      ministryOffers: ministryOffers.map(
        ({ ministryName, ministryAccessLevel, roleNames, inviterName }) => ({
          ministryName,
          ministryAccessLevel,
          roleNames,
          inviterName,
        }),
      ),
    };
    return this.prepareAndDeliver({
      message,
      payload,
      locale: this.localeFor({ email: offer.email }),
    });
  }

  private async processInvitationMessage({
    message,
  }: ProcessInvitationMessageInput): Promise<'sent' | 'failed'> {
    const invitation = await this.invitationRepository.findById({
      churchId: message.churchId,
      ministryInvitationId: message.payload.ministryInvitationId,
    });

    if (!invitation || invitation.status !== 'pending') {
      await this.failTerminally({
        message,
        reason: 'Invitation is no longer pending',
      });
      return 'failed';
    }
    if (message.emailDelivery) {
      return this.deliverEmail({ message, delivery: message.emailDelivery });
    }

    const [church, ministry, email, inviterName] = await Promise.all([
      this.churchRepository.getById({ id: message.churchId }),
      this.ministryRepository.getById({
        churchId: message.churchId,
        id: invitation.ministryId,
      }),
      this.invitationRepository.resolveRecipientEmail({
        ministryInvitation: invitation,
      }),
      this.churchRepository.findUserName({ userId: invitation.inviterId }),
    ]);
    const roles = await Promise.all(
      invitation.roleIds.map((roleId) =>
        this.roleRepository.getById({ churchId: message.churchId, id: roleId }),
      ),
    );

    if (inviterName === null) {
      // T1 names who invited; without it there is nothing correct to send.
      await this.failTerminally({
        message,
        reason: 'Invitation inviter could not be resolved',
      });
      return 'failed';
    }

    const payload: ChainedInvitationEmail = {
      kind: message.kind,
      to: email,
      churchName: church.name,
      churchLogoUrl: message.payload.churchLogoUrl,
      churchAccent: message.payload.churchAccent,
      churchLocality: message.payload.churchLocality,
      ministryName: ministry.name,
      ministryAccessLevel: invitation.ministryAccessLevel,
      roleNames: roles.map((role) => role.name),
      inviterName,
      expiresAt: invitation.expiresAt,
      churchTimezone: church.timezone,
      redemptionUrl: webLink({
        baseUrl: this.webBaseUrl,
        path: redemptionPathFor(invitation),
      }),
    };

    return this.prepareAndDeliver({
      message,
      payload,
      locale: this.localeFor({ email }),
    });
  }

  private localeFor({ email }: LocaleForInput): EmailLocale {
    return recipientLocale({
      recipient: { email },
      defaultLocale: this.defaultLocale,
    });
  }

  /** The invitation's display facts, read now; `null` once it is no longer
   * pending or its inviter has no name. */
  private async loadPendingInvitationFacts({
    churchId,
    ministryInvitationId,
    churchLogoUrl,
    churchAccent,
    churchLocality,
  }: LoadPendingInvitationFactsInput): Promise<MinistryInvitationDeliveryFacts | null> {
    const invitation = await this.invitationRepository.findById({
      churchId,
      ministryInvitationId,
    });
    if (!invitation || invitation.status !== 'pending') return null;
    const [church, ministry, roles, inviterName] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      this.ministryRepository.getById({ churchId, id: invitation.ministryId }),
      Promise.all(
        invitation.roleIds.map((roleId) =>
          this.roleRepository.getById({ churchId, id: roleId }),
        ),
      ),
      this.churchRepository.findUserName({ userId: invitation.inviterId }),
    ]);
    // N1 names who invited, as T1 does; without a name there is nothing correct to send.
    if (inviterName === null) return null;
    return {
      ministryInvitationId: invitation.id,
      ministryId: invitation.ministryId,
      ministryName: ministry.name,
      churchName: church.name,
      churchLogoUrl,
      churchAccent,
      churchLocality,
      churchTimezone: church.timezone,
      inviterName,
      ministryAccessLevel: invitation.ministryAccessLevel,
      roleNames: roles.map((role) => role.name),
      expiresAt: invitation.expiresAt,
      redemptionUrl: webLink({
        baseUrl: this.webBaseUrl,
        path: redemptionPathFor(invitation),
      }),
    };
  }

  /** The kind's display facts, read now; `null` when the kind's subject is gone. */
  private async loadDeliveryFacts({
    churchId,
    to,
    request,
  }: LoadDeliveryFactsInput): Promise<NotificationDeliveryData | null> {
    switch (request.kind) {
      case 'ministry_invitation':
        return this.loadPendingInvitationFacts({
          churchId,
          ministryInvitationId: request.data.ministryInvitationId,
          churchLogoUrl: request.data.churchLogoUrl,
          churchAccent: request.data.churchAccent,
          churchLocality: request.data.churchLocality,
        });
      case 'availability_opened':
      case 'availability_reminder':
        return this.schedulingFacts.availability({
          churchId,
          userId: to.userId,
          data: request.data,
        });
      case 'cycle_ready_to_prepare':
        return this.schedulingFacts.cycleReadyToPrepare({
          churchId,
          data: request.data,
        });
      case 'schedule_published':
      case 'schedule_updated':
      case 'event_cancelled':
      case 'swap_request_covered':
        return {
          ...request.data,
          actionUrl: webLink({
            baseUrl: this.webBaseUrl,
            path: '/app/my-schedule',
          }),
        };
      case 'swap_request':
        return {
          ...request.data,
          actionUrl: webLink({
            baseUrl: this.webBaseUrl,
            path: `/app/schedules/${request.data.ministryId}/${request.data.cycleId}/assign?swapRequest=${request.data.swapRequestId}`,
          }),
        };
      case 'event_changed': {
        const { cycleId, ministries } = request.data;
        const [only, ...others] = ministries;
        const path =
          only && others.length === 0
            ? `/app/schedules/${only.id}/${cycleId}`
            : `/app/schedules?cycleId=${cycleId}&ministryIds=${ministries.map(({ id }) => id).join(',')}`;
        return {
          ...request.data,
          actionUrl: webLink({ baseUrl: this.webBaseUrl, path }),
        };
      }
      case 'swap_request_answered':
      case 'swap_request_placed':
        return {
          ...request.data,
          actionUrl: webLink({
            baseUrl: this.webBaseUrl,
            path: `/app/my-schedule/${request.data.assignmentId}`,
          }),
        };
      case 'transfer_ministry_digest':
      case 'transfer_leaderless_ministry':
        return this.loadTransferDigestFacts({ churchId, to, request });
      case 'ministry_added':
        return this.loadMinistryAddedFacts({ churchId, data: request.data });
      case 'ministry_removed':
        return this.loadMinistryRemovedFacts({ churchId, data: request.data });
      case 'ministry_leader_level_changed':
        return this.loadMinistryLeaderLevelChangedFacts({
          churchId,
          data: request.data,
        });
    }
  }

  /** The Ministry named now; `null` when it is gone. */
  private async loadMinistryLeaderLevelChangedFacts({
    churchId,
    data,
  }: LoadMinistryLeaderLevelChangedFactsInput): Promise<MinistryLeaderLevelChangedDeliveryFacts | null> {
    try {
      const [church, ministry] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
      ]);
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        ministryAccessLevel: data.ministryAccessLevel,
        churchName: church.name,
        actionUrl: webLink({ baseUrl: this.webBaseUrl, path: '/app' }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /**
   * The Ministry, the adder and the membership's level and Roles, read now;
   * `null` when any is gone, so nothing is ever invented.
   */
  private async loadMinistryAddedFacts({
    churchId,
    data,
  }: LoadMinistryAddedFactsInput): Promise<MinistryAddedDeliveryFacts | null> {
    try {
      const [church, ministry, actorName, standing] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
        this.churchRepository.findUserName({
          userId: UserId.from(data.actorId),
        }),
        this.membershipRepository.findStanding({
          churchId,
          membershipId: data.membershipId,
        }),
      ]);
      if (actorName === null || !standing) return null;
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        actorName,
        ministryAccessLevel: standing.ministryAccessLevel,
        roleNames: standing.roleNames,
        // Resolved when the add committed; absent on rows stored before them.
        ...(data.openChecks && { openChecks: data.openChecks }),
        ...(data.publishedSchedules && {
          publishedSchedules: data.publishedSchedules,
        }),
        churchName: church.name,
        actionUrl: webLink({ baseUrl: this.webBaseUrl, path: '/app' }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /** The Ministry and remover named now; `null` when either is gone. */
  private async loadMinistryRemovedFacts({
    churchId,
    data,
  }: LoadMinistryRemovedFactsInput): Promise<MinistryRemovedDeliveryFacts | null> {
    try {
      const [church, ministry, actorName] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
        this.churchRepository.findUserName({
          userId: UserId.from(data.actorId),
        }),
      ]);
      if (actorName === null) return null;
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        actorName,
        ...(data.message ? { message: data.message } : {}),
        churchName: church.name,
        actionUrl: webLink({ baseUrl: this.webBaseUrl, path: '/app' }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /** Transfer facts are historical: the retired profile and the audit rows
   * never change, so they always resolve. */
  private async loadTransferDigestFacts({
    churchId,
    to,
    request,
  }: LoadTransferDigestFactsInput): Promise<TransferDigestDeliveryFacts> {
    const details = await this.volunteerTransferRepository.getDigestDetails({
      churchId,
      ministryId: request.data.ministryId,
      volunteerId: request.data.volunteerId,
      correlationId: request.data.transferCorrelationId,
      recipientUserId: to.userId,
    });
    return {
      churchName: details.churchName,
      churchTimezone: details.churchTimezone,
      recipientFirstName: firstNameOf(details.recipientName),
      ministryName: details.ministryName,
      volunteerName: details.volunteerName,
      withdrawnAssignments: details.withdrawnAssignments.map(
        ({ startsAt, endsAt, ...names }) => ({
          ...names,
          startsAt: fromDate({ date: startsAt }),
          endsAt: fromDate({ date: endsAt }),
        }),
      ),
      actionUrl: webLink({ baseUrl: this.webBaseUrl, path: '/app/schedules' }),
    };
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
    // Rows queued before the Church identity existed render name-only.
    const request = notificationRequestDataSchemas[kind]?.safeParse({
      churchLogoUrl: null,
      churchAccent: null,
      ...(data as Partial<typeof data>),
    });
    if (
      !request?.success &&
      (kind === 'schedule_published' || kind === 'schedule_updated')
    ) {
      await this.skipDelivery({
        message,
        why: 'its frozen facts predate a required field',
      });
      return 'sent';
    }
    if (!request?.success) {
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
      !notificationDeliveryFactsSchemas[kind].safeParse(facts).success
    ) {
      // Frozen before a required fact existed: never render a guess.
      await this.skipDelivery({
        message,
        why: 'its frozen facts predate a required field',
      });
      return 'sent';
    }
    if (!facts) {
      const resolved = await this.loadDeliveryFacts({
        churchId: message.churchId,
        to,
        // Parsed by this kind's own schema just above.
        request: { kind, data: request.data } as NotificationRequest,
      });
      if (!resolved) {
        if (kind === 'ministry_invitation') {
          const stillPending = await this.invitationRepository.findById({
            churchId: message.churchId,
            ministryInvitationId: (request.data as MinistryInvitationSubject)
              .ministryInvitationId,
          });
          await this.failTerminally({
            message,
            reason:
              stillPending?.status === 'pending'
                ? 'Invitation inviter could not be resolved'
                : 'Invitation is no longer pending',
          });
          return 'failed';
        }
        // The change is gone before anything was delivered: nothing to render.
        await this.skipDelivery({
          message,
          why: 'its context no longer exists',
        });
        return 'sent';
      }
      // The identity frozen at queue time, never the Church's current one.
      const { churchLogoUrl, churchAccent } = request.data;
      facts = { ...resolved, churchLogoUrl, churchAccent };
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
    payload,
    locale,
  }: PrepareAndDeliverInput): Promise<'sent' | 'failed'> {
    const delivery = await this.unitOfWork.run((tx) =>
      this.outboxRepository.recordEmailPrepared({
        id: message.id,
        email: this.emailSender.prepare({ payload, locale }),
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
      const result = await this.emailSender.deliver({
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

/** The greeting's name: the first word of the User's display name. */
function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
