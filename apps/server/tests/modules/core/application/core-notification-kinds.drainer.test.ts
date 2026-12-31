// biome-ignore-all lint/style/useNamingConvention: Sentry event fields are snake_case on the wire
import { appConfig } from '@church/app-config';
import { EmailSendError } from '@lunalabs/email';
import { OutboxDrainer } from '@lunalabs/notifications';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildNotificationKinds } from '@/main/di/build-notification-kinds';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { SentryErrorReporter } from '@/modules/core/infrastructure/services/sentry-error-reporter';
import type { Tracing } from '@/shared/domain/contracts/infrastructure/tracing';
import {
  type CapturedReports,
  captureErrorReports,
} from '@/tests/test-support/error-report-capture';

const churchId = 'church_1' as ChurchId;
const ministryId = 'ministry_1' as MinistryId;
const inviterId = 'inviter_1' as UserId;
const roleId = 'role_1' as RoleId;
const fakeTx = { id: 'fake-tx' } as never;

const outboxRepository = {
  claimPending: vi.fn(),
  markSent: vi.fn(),
  markFailed: vi.fn(),
  recordEmailPrepared: vi.fn(),
  recordEmailDelivered: vi.fn(),
  deleteSentBefore: vi.fn(),
  emptyFailedBefore: vi.fn(),
};
const invitationRepository = {
  findById: vi.fn(),
  resolveRecipientEmail: vi.fn(),
  findPendingChurchOffer: vi.fn(),
};
const churchRepository = { getById: vi.fn(), findUserName: vi.fn() };
const ministryRepository = { getById: vi.fn() };
const roleRepository = { getById: vi.fn() };
const volunteerTransferRepository = { getDigestDetails: vi.fn() };
const emailSender = {
  prepare: vi.fn((input: { payload: unknown }) => ({
    payload: input.payload,
    locale: 'en',
    request: {},
  })),
  deliver: vi.fn(),
};
const DELIVERY_TRACE_ID = 'd'.repeat(32);
const spanNames: string[] = [];
const tracing: Tracing = {
  inSpan: ({ name, run }) => {
    spanNames.push(name);
    return run();
  },
  activeTraceId: () => DELIVERY_TRACE_ID,
};
const unitOfWork = { run: vi.fn((fn: (tx: unknown) => unknown) => fn(fakeTx)) };

function createDrainer(): OutboxDrainer {
  return new OutboxDrainer({
    outboxRepository: outboxRepository as never,
    kinds: buildNotificationKinds({
      config: appConfig,
      invitationRepository: invitationRepository as never,
      churchRepository: churchRepository as never,
      churchModuleRepository: {} as never,
      billingAudienceRepository: {} as never,
      platformSettingsRepository: {} as never,
      billingStanding: {} as never,
      chargeRepository: {} as never,
      billNoticeRepository: {} as never,
      ministryRepository: ministryRepository as never,
      roleRepository: roleRepository as never,
      membershipRepository: {} as never,
      volunteerTransferRepository: volunteerTransferRepository as never,
      ownershipTransferRepository: {} as never,
      schedulingFacts: {} as never,
      emailPreparer: emailSender as never,
      webBaseUrl: 'https://app.test',
      authorityManager: {} as never,
    }),
    emailTransport: emailSender as never,
    notifier: { send: vi.fn() },
    unitOfWork: unitOfWork as never,
    policy: appConfig.outbox,
    errorReporter: new SentryErrorReporter(),
    tracing,
  });
}

let reports: CapturedReports;

beforeAll(() => {
  reports = captureErrorReports();
});

function buildMessage(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'outbox_1',
    churchId,
    kind: 'invitation.chained',
    payload: { ministryInvitationId: 'invitation_1' },
    status: 'processing',
    attempts: 0,
    scheduledFor: new Date(),
    correlationId: 'corr_1',
    ...overrides,
  };
}

function buildInvitation(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'invitation_1',
    churchId,
    ministryId,
    kind: 'ministry-only',
    status: 'pending',
    ministryAccessLevel: 'volunteer',
    roleIds: [roleId],
    expiresAt: new Date('2026-08-01T00:00:00Z'),
    inviterId,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  reports.clear();
  spanNames.length = 0;
  // Like the repository: the stored delivery, nothing confirmed yet.
  outboxRepository.recordEmailPrepared.mockImplementation(
    async ({ tx: _tx, id: _id, ...delivery }) => ({
      ...delivery,
      frozenMode: undefined,
      confirmedDestinations: [],
    }),
  );
  churchRepository.getById.mockResolvedValue({
    name: 'Grace Church',
    timezone: 'America/Sao_Paulo',
  });
  churchRepository.findUserName.mockResolvedValue('Pastor Ana');
  ministryRepository.getById.mockResolvedValue({ name: 'Worship Team' });
  roleRepository.getById.mockResolvedValue({ name: 'Vocalist' });
  invitationRepository.resolveRecipientEmail.mockResolvedValue(
    'invitee@example.com',
  );
});

describe('OutboxDrainer.drainOnce', () => {
  it('sends a claimed pending invitation and marks it sent', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'outbox-message/outbox_1',
        email: expect.objectContaining({
          payload: expect.objectContaining({
            kind: 'invitation.chained',
            to: 'invitee@example.com',
            churchName: 'Grace Church',
            ministryName: 'Worship Team',
            roleNames: ['Vocalist'],
            inviterName: 'Pastor Ana',
            churchTimezone: 'America/Sao_Paulo',
          }),
        }),
      }),
    );
    expect(emailSender.prepare).toHaveBeenCalledWith(
      expect.objectContaining({ locale: appConfig.defaultLocale }),
    );
    expect(churchRepository.findUserName).toHaveBeenCalledWith({
      userId: inviterId,
    });
    expect(outboxRepository.markSent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        providerMessageId: 'provider-1',
      }),
    );
  });

  // Spec #1545: an invitation stays valid once its sender deleted their
  // account, and its email names nobody instead of being refused.
  it('sends with no sender once the sender deleted their account', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(
      buildInvitation({ inviterId: null }),
    );
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(churchRepository.findUserName).not.toHaveBeenCalled();
    expect(emailSender.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        email: expect.objectContaining({
          payload: expect.objectContaining({
            kind: 'invitation.chained',
            to: 'invitee@example.com',
            inviterName: null,
          }),
        }),
      }),
    );
    expect(outboxRepository.markFailed).not.toHaveBeenCalled();
  });

  it('fails terminally without sending when a linked inviter has no name', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    churchRepository.findUserName.mockResolvedValue(null);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.prepare).not.toHaveBeenCalled();
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        status: 'failed',
        lastError: 'Invitation inviter could not be resolved',
      }),
    );
  });

  it('fails terminally without sending when the invitation no longer exists', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(null);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'outbox_1', status: 'failed' }),
    );
  });

  it('fails terminally without sending when the invitation is no longer pending', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(
      buildInvitation({ status: 'canceled' }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('reschedules a retryable failure with backoff, below the attempt cap', async () => {
    const message = buildMessage({ attempts: 1 });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockRejectedValue(
      new EmailSendError({ message: 'rate limited', retryable: true }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        attempts: 2,
        status: 'pending',
        lastError: 'EMAIL_SEND_FAILED',
        scheduledFor: expect.any(Date),
      }),
    );
  });

  it('fails terminally once a retryable failure exhausts the attempt cap', async () => {
    const { maxAttempts } = appConfig.outbox;
    const message = buildMessage({ attempts: maxAttempts - 1 });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockRejectedValue(
      new EmailSendError({ message: 'rate limited', retryable: true }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        attempts: maxAttempts,
        status: 'failed',
      }),
    );
  });

  it('fails terminally immediately for a non-retryable failure', async () => {
    const message = buildMessage();
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockRejectedValue(
      new EmailSendError({ message: 'invalid recipient', retryable: false }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ attempts: 1, status: 'failed' }),
    );
  });

  it('reports a terminal delivery failure once, by id and kind only', async () => {
    outboxRepository.markFailed.mockResolvedValue(true);
    outboxRepository.claimPending.mockResolvedValue([buildMessage()]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockRejectedValue(
      new EmailSendError({
        message: 'invalid recipient invitee@example.com',
        retryable: false,
      }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    const events = await reports.settle();
    expect(events).toHaveLength(1);
    expect(spanNames).toEqual(['outbox.delivery']);
    expect(events[0]?.tags).toMatchObject({
      trace_id: DELIVERY_TRACE_ID,
      outbox_message_id: 'outbox_1',
      outbox_kind: 'invitation.chained',
    });
    expect(events[0]?.exception).toMatchObject({
      values: [{ type: 'OutboxDeliveryFailedError' }],
    });
    expect(reports.envelopes.join('\n')).not.toContain('invitee@example.com');
  });

  it('does not report a failure that will be retried', async () => {
    outboxRepository.claimPending.mockResolvedValue([buildMessage()]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver.mockRejectedValue(
      new EmailSendError({ message: 'rate limited', retryable: true }),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(await reports.settle()).toEqual([]);
  });

  it('fails a Church offer T1 terminally once the offer is no longer pending', async () => {
    const message = buildMessage({
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: 'church-invitation-1' },
    });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findPendingChurchOffer.mockResolvedValue(null);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        lastError: 'Invitation is no longer pending',
      }),
    );
  });

  it('sends the Church offer T1 for the halves still pending when a sibling closed meanwhile', async () => {
    const message = buildMessage({
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: 'church-invitation-1' },
    });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findPendingChurchOffer.mockResolvedValue({
      email: 'invitee@example.com',
      churchAccessLevel: 'admin',
      expiresAt: new Date('2026-08-01T00:00:00Z'),
      pendingMinistryInvitationIds: ['invitation_1', 'invitation_2'],
    });
    invitationRepository.findById.mockImplementation(
      async ({ ministryInvitationId }: { ministryInvitationId: string }) =>
        buildInvitation({
          id: ministryInvitationId,
          status:
            ministryInvitationId === 'invitation_2' ? 'rejected' : 'pending',
        }),
    );
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          ministryOffers: [
            expect.objectContaining({ inviterName: 'Pastor Ana' }),
          ],
        }),
      }),
    );
  });

  it('keeps a Church offer T1 half whose sender deleted their account, unnamed', async () => {
    const message = buildMessage({
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: 'church-invitation-1' },
    });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findPendingChurchOffer.mockResolvedValue({
      email: 'invitee@example.com',
      churchAccessLevel: 'admin',
      expiresAt: new Date('2026-08-01T00:00:00Z'),
      pendingMinistryInvitationIds: ['invitation_1', 'invitation_2'],
    });
    invitationRepository.findById.mockImplementation(
      async ({ ministryInvitationId }: { ministryInvitationId: string }) =>
        ministryInvitationId === 'invitation_2'
          ? buildInvitation({ id: ministryInvitationId, inviterId: null })
          : buildInvitation({ id: ministryInvitationId }),
    );
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          ministryOffers: [
            expect.objectContaining({ inviterName: 'Pastor Ana' }),
            expect.objectContaining({ inviterName: null }),
          ],
        }),
      }),
    );
  });

  it('leaves out a Church offer T1 half whose linked inviter has no name', async () => {
    const message = buildMessage({
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: 'church-invitation-1' },
    });
    outboxRepository.claimPending.mockResolvedValue([message]);
    invitationRepository.findPendingChurchOffer.mockResolvedValue({
      email: 'invitee@example.com',
      churchAccessLevel: 'admin',
      expiresAt: new Date('2026-08-01T00:00:00Z'),
      pendingMinistryInvitationIds: ['invitation_1', 'invitation_2'],
    });
    invitationRepository.findById.mockImplementation(
      async ({ ministryInvitationId }: { ministryInvitationId: string }) =>
        ministryInvitationId === 'invitation_2'
          ? buildInvitation({ id: ministryInvitationId, inviterId: 'nameless' })
          : buildInvitation({ id: ministryInvitationId }),
    );
    churchRepository.findUserName.mockImplementation(
      async ({ userId }: { userId: string }) =>
        userId === 'nameless' ? null : 'Pastor Ana',
    );
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          ministryOffers: [
            expect.objectContaining({ inviterName: 'Pastor Ana' }),
          ],
        }),
      }),
    );
  });

  it('aggregates counts across multiple claimed messages', async () => {
    const sentMessage = buildMessage({ id: 'outbox_sent' });
    const failedMessage = buildMessage({
      id: 'outbox_failed',
      kind: 'invitation.church-bootstrap',
      payload: { churchInvitationId: 'church-invitation-1' },
    });
    outboxRepository.claimPending.mockResolvedValue([
      sentMessage,
      failedMessage,
    ]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    invitationRepository.findPendingChurchOffer.mockResolvedValue(null);
    emailSender.deliver.mockResolvedValue({ providerMessageId: 'provider-1' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1 });
  });

  it('retries only the row whose delivery throws an unexpected error, keeping the batch going', async () => {
    const broken = buildMessage({ id: 'outbox_broken' });
    const healthy = buildMessage({ id: 'outbox_healthy' });
    outboxRepository.claimPending.mockResolvedValue([broken, healthy]);
    invitationRepository.findById.mockResolvedValue(buildInvitation());
    emailSender.deliver
      .mockRejectedValueOnce(new TypeError('boom for invitee@example.com'))
      .mockResolvedValueOnce({ providerMessageId: 'provider-2' });

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_broken',
        attempts: 1,
        status: 'pending',
        lastError: 'TypeError',
        scheduledFor: expect.any(Date),
      }),
    );
    expect(outboxRepository.markSent).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'outbox_healthy' }),
    );
  });

  it('leaves a row retryable, sending nothing, when a read before the send fails', async () => {
    outboxRepository.claimPending.mockResolvedValue([buildMessage()]);
    invitationRepository.findById.mockRejectedValue(
      new Error('connection terminated'),
    );

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledTimes(1);
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        attempts: 1,
        status: 'pending',
        lastError: 'Error',
        scheduledFor: expect.any(Date),
      }),
    );
    expect(await reports.settle()).toEqual([]);
  });

  it('fails a row terminally once unexpected errors exhaust the attempt cap', async () => {
    const { maxAttempts } = appConfig.outbox;
    outboxRepository.claimPending.mockResolvedValue([
      buildMessage({ attempts: maxAttempts - 1 }),
    ]);
    invitationRepository.findById.mockRejectedValue(
      new Error('connection terminated'),
    );

    await createDrainer().drainOnce({ limit: 10 });

    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        attempts: maxAttempts,
        status: 'failed',
        lastError: 'Error',
      }),
    );
  });

  it('refuses a notification whose kind no handler registered, sending nothing', async () => {
    outboxRepository.claimPending.mockResolvedValue([
      buildMessage({
        kind: 'notification',
        payload: {
          to: { churchId, userId: inviterId },
          kind: 'unknown_kind',
          data: {},
        },
        channelOutcomes: {},
      }),
    ]);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        status: 'failed',
        lastError: 'Unregistered notification kind "unknown_kind"',
      }),
    );
  });

  it('refuses an outbox message whose kind no handler registered, sending nothing', async () => {
    outboxRepository.claimPending.mockResolvedValue([
      buildMessage({ kind: 'invitation.unknown' }),
    ]);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'outbox_1',
        status: 'failed',
        lastError: 'Unregistered outbox message kind "invitation.unknown"',
      }),
    );
  });

  it('fails a reclaimed row terminally once its lost attempts reach the cap', async () => {
    outboxRepository.claimPending.mockResolvedValue([
      buildMessage({ attempts: appConfig.outbox.maxAttempts }),
    ]);

    const result = await createDrainer().drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.deliver).not.toHaveBeenCalled();
    expect(outboxRepository.markFailed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'outbox_1', status: 'failed' }),
    );
  });
});
