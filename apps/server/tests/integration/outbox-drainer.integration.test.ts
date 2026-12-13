import { type AppConfig, appConfig } from '@church/app-config';
import {
  church,
  invitation as churchInvitation,
  member as churchMember,
  ministry,
  ministryInvitation,
  ministryMembership,
  notification,
  organization,
  outboxMessage,
  role,
  runtimeConfiguration,
  shift,
  shiftRequirement,
  user as userTable,
  volunteer as volunteerTable,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  addMilliseconds,
  fromDate,
  type Instant,
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { DbOutboxDrainer } from '@/application/db-outbox-drainer';
import { DbVolunteerTransferManager } from '@/application/db-volunteer-transfer-manager';
import { UndoWindows } from '@/application/undo-windows';
import {
  ChurchId,
  MinistryId,
  MinistryInvitationId,
  RoleId,
  UserId,
} from '@/domain/branded-ids';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { UndoWindow } from '@/domain/contracts/application/undo-window';
import type {
  DeliverEmailInput,
  EmailSender,
} from '@/domain/contracts/infrastructure/email-sender';
import type {
  CreateNotificationInput,
  NotificationRepository,
} from '@/domain/contracts/infrastructure/notification.repository';
import type { RedemptionIdentityGateway } from '@/domain/contracts/infrastructure/redemption-identity-gateway';
import { EmailSendError } from '@/domain/errors/email-send-error';
import { UndoWindowClosedError } from '@/domain/errors/undo-window-closed';
import {
  DrizzleNotificationRepository,
  DrizzleRuntimeConfigurationRepository,
  DrizzleSecurityLogRepository,
} from '@/infrastructure/repositories';
import { CaptureEmailSender } from '@/infrastructure/services/capture-email-sender';
import { DeliveryModeEmailSender } from '@/infrastructure/services/delivery-mode-email-sender';
import { OtelTracing } from '@/infrastructure/services/otel-tracing';
import { provisionChurch } from '@/scripts/provision-church';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignedShift,
  buildCycle,
  buildEvent,
  buildMinistryParticipation,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import { storeMemberInvitation } from '@/tests/test-support/stored-member-invitation';

const {
  outboxRepository,
  ministryInvitationRepository,
  churchRepository,
  ministryRepository,
  roleRepository,
  membershipRepository,
  volunteerRepository,
  volunteerTransferRepository,
  unitOfWork,
  notifications,
  schedulingFacts,
  buildNotifier,
  churchIdentity,
  manager,
} = createMinistryInvitationTestHarness({ db: testDb });

let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
});

interface BuildDrainerInput {
  emailSender: EmailSender;
}

function buildDrainer({ emailSender }: BuildDrainerInput): DbOutboxDrainer {
  return new DbOutboxDrainer({
    outboxRepository,
    invitationRepository: ministryInvitationRepository,
    churchRepository,
    ministryRepository,
    roleRepository,
    membershipRepository,
    volunteerTransferRepository,
    emailSender,
    notifier: buildNotifier({ emailSender }),
    schedulingFacts,
    unitOfWork,
    config: appConfig,
    webBaseUrl: 'https://app.test',
    errorReporter: { report: () => undefined },
    tracing: new OtelTracing(),
  });
}

// An email with no User takes the chained path, which names the inviter.
async function mintInvitation(): Promise<void> {
  await manager.mint({
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email: 'newcomer@fixture.test',
    ministryAccessLevel: 'volunteer',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
}

interface MintOrStoreInput {
  email: string;
}

/** Mints for someone outside the Church; a Church Member's invitation can only be a stored one (ADR-0019). */
async function mintOrStore({ email }: MintOrStoreInput): Promise<void> {
  const input = {
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email,
    ministryAccessLevel: 'volunteer' as const,
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  };
  if (email === `${fixture.memberNoVolunteerA}@fixture.test`) {
    await storeMemberInvitation({ db: testDb, churchIdentity, ...input });
  } else {
    await manager.mint(input);
  }
}

describe('DbOutboxDrainer (integration)', () => {
  it('sends a real minted invitation end to end and marks it sent', async () => {
    await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]).toMatchObject({
      kind: 'invitation.ministry',
      to: `${fixture.memberNoVolunteerA}@fixture.test`,
      churchName: fixture.churchA.name,
    });
  });

  it('still names an inviter who left the Church before the drain', async () => {
    await mintInvitation();
    await testDb
      .delete(churchMember)
      .where(eq(churchMember.userId, fixture.adminA));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    const [pending] = await testDb
      .select({ id: churchInvitation.id })
      .from(churchInvitation)
      .where(eq(churchInvitation.email, 'newcomer@fixture.test'));
    expect(emailSender.sent[0]).toMatchObject({
      kind: 'invitation.chained',
      inviterName: 'Fixture Admin A',
      // The paired link opens the Church half; the server resolves the Ministry.
      redemptionUrl: `https://app.test/invitations/church/${pending?.id}`,
    });
  });

  it('fails terminally, sending nothing, when the inviter name is blank', async () => {
    await mintInvitation();
    await testDb
      .update(userTable)
      .set({ name: '   ' })
      .where(eq(userTable.id, fixture.adminA));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.sent).toHaveLength(0);
  });

  it('two concurrent drains of the same message never send twice', async () => {
    await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    const emailSenderA = new CaptureEmailSender({ appName: 'Church' });
    const emailSenderB = new CaptureEmailSender({ appName: 'Church' });

    const [resultA, resultB] = await Promise.all([
      buildDrainer({ emailSender: emailSenderA }).drainOnce({ limit: 1 }),
      buildDrainer({ emailSender: emailSenderB }).drainOnce({ limit: 1 }),
    ]);

    const totalClaimed = resultA.claimed + resultB.claimed;
    const totalSent = resultA.sent + resultB.sent;
    const totalCaptured = emailSenderA.sent.length + emailSenderB.sent.length;

    expect(totalClaimed).toBe(1);
    expect(totalSent).toBe(1);
    expect(totalCaptured).toBe(1);
  });
});

type FailureMode = 'before-provider' | 'after-provider';

interface QueueFailureInput {
  mode: FailureMode;
  retryable: boolean;
}

/**
 * The capture adapter with injected failures. `after-provider` records the
 * email and then throws — the ambiguous case where the provider accepted the
 * request but the response was lost.
 */
class FlakyEmailSender extends CaptureEmailSender {
  private readonly failures: QueueFailureInput[] = [];
  readonly attemptedKeys: (string | undefined)[] = [];

  queueFailure(failure: QueueFailureInput): void {
    this.failures.push(failure);
  }

  override async deliver(input: DeliverEmailInput) {
    this.attemptedKeys.push(input.idempotencyKey);
    const failure = this.failures.shift();
    if (failure?.mode === 'after-provider') await super.deliver(input);
    if (failure) {
      throw new EmailSendError({
        message: `injected ${failure.mode} failure`,
        retryable: failure.retryable,
      });
    }
    return super.deliver(input);
  }
}

describe('DbOutboxDrainer — sent row retention (#1487 P21, integration)', () => {
  const at = '2026-11-02T12:00:00.000Z' as Instant;
  const { sentRetentionMs } = appConfig.outbox;
  const ago = (ms: number) =>
    toDate({ instant: addMilliseconds({ instant: at, milliseconds: -ms }) });

  beforeEach(() => {
    setTestClock({ instant: at });
  });

  afterEach(() => {
    resetClock();
  });

  interface SeedRowInput {
    status: 'sent' | 'failed';
    sentAt: Date;
    kind?: 'notification' | 'invitation.chained';
    payload?: Record<string, unknown>;
  }

  async function seedRow({
    status,
    sentAt,
    kind = 'notification',
    payload = { kind: 'schedule_published' },
  }: SeedRowInput): Promise<string> {
    const [row] = await testDb
      .insert(outboxMessage)
      .values({
        churchId: fixture.churchA.id,
        kind,
        payload,
        status,
        sentAt,
        scheduledFor: sentAt,
        correlationId: 'retention',
      })
      .returning({ id: outboxMessage.id });
    if (!row) throw new Error('outbox insert failed');
    return row.id;
  }

  async function remainingIds(): Promise<string[]> {
    const rows = await testDb
      .select({ id: outboxMessage.id })
      .from(outboxMessage);
    return rows.map(({ id }) => id).sort();
  }

  it('deletes sent rows past the retention that no notification or invitation needs', async () => {
    const old = ago(sentRetentionMs + 1);
    const expired = await seedRow({ status: 'sent', sentAt: old });
    const inInbox = await seedRow({ status: 'sent', sentAt: old });
    await testDb.insert(notification).values({
      userId: fixture.adminA,
      churchId: fixture.churchA.id,
      kind: 'schedule_published',
      data: {},
      sourceOutboxId: inInbox,
    });
    const recent = await seedRow({
      status: 'sent',
      sentAt: ago(sentRetentionMs - 1),
    });
    const failed = await seedRow({ status: 'failed', sentAt: old });
    // The invitation lists read an offer's delivery from its outbox rows.
    const invitationEmail = await seedRow({
      status: 'sent',
      sentAt: old,
      kind: 'invitation.chained',
      payload: { ministryInvitationId: crypto.randomUUID() },
    });

    await buildDrainer({
      emailSender: new CaptureEmailSender({ appName: 'Church' }),
    }).drainOnce({
      limit: 10,
    });

    expect(await remainingIds()).toEqual(
      [inInbox, recent, failed, invitationEmail].sort(),
    );
    expect(await remainingIds()).not.toContain(expired);
  });

  it('prunes at most once an hour, not on every poll', async () => {
    const drainer = buildDrainer({
      emailSender: new CaptureEmailSender({ appName: 'Church' }),
    });
    await drainer.drainOnce({ limit: 10 });
    const expired = await seedRow({
      status: 'sent',
      sentAt: ago(sentRetentionMs + 1),
    });

    await drainer.drainOnce({ limit: 10 });
    expect(await remainingIds()).toEqual([expired]);

    setTestClock({
      instant: addMilliseconds({ instant: at, milliseconds: 60 * 60 * 1000 }),
    });
    await drainer.drainOnce({ limit: 10 });
    expect(await remainingIds()).toEqual([]);
  });
});

describe('DbOutboxDrainer — invitation email retry safety (issue #619, integration)', () => {
  const firstAttempt = '2026-11-02T12:00:00.000Z' as Instant;
  const { emailIdempotencyRetentionMs, maxAttempts, backoffCapMinutes } =
    appConfig.outbox;

  beforeEach(() => {
    setTestClock({ instant: firstAttempt });
  });

  afterEach(() => {
    resetClock();
  });

  interface MintForInput {
    email: string;
  }

  async function mintFor({ email }: MintForInput): Promise<void> {
    await mintOrStore({ email });
  }

  const memberEmail = () => `${fixture.memberNoVolunteerA}@fixture.test`;

  interface AdvanceClockInput {
    ms: number;
  }

  function advanceClockFromFirstAttempt({ ms }: AdvanceClockInput): void {
    setTestClock({
      instant: addMilliseconds({ instant: firstAttempt, milliseconds: ms }),
    });
  }

  async function onlyRow() {
    const [row, ...rest] = await testDb.select().from(outboxMessage);
    if (!row || rest.length > 0) throw new Error('expected one outbox row');
    return row;
  }

  it('persists the exact prepared request, stable key and first-attempt Instant before the first attempt', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });

    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    const row = await onlyRow();
    expect(row).toMatchObject({
      status: 'pending',
      emailIdempotencyKey: `outbox-message/${row.id}`,
      emailFirstAttemptAt: new Date(firstAttempt),
      emailDeliveredAt: null,
    });
    expect(row.emailRequest).toMatchObject({
      locale: appConfig.defaultLocale,
      request: { to: memberEmail() },
    });
    expect(emailSender.attemptedKeys).toEqual([`outbox-message/${row.id}`]);
  });

  it('resends the stored content after a Ministry rename, under the same key', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    const [original] = await testDb
      .select({ name: ministry.name })
      .from(ministry)
      .where(eq(ministry.id, fixture.ministryOneA));
    await testDb
      .update(ministry)
      .set({ name: 'Renamed Ministry' })
      .where(eq(ministry.id, fixture.ministryOneA));
    advanceClockFromFirstAttempt({ ms: backoffCapMinutes * 60_000 });

    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered).toHaveLength(1);
    expect(emailSender.sent[0]).toMatchObject({
      ministryName: original?.name,
    });
    expect(emailSender.delivered[0]?.request.html).not.toContain(
      'Renamed Ministry',
    );
    const [firstKey, secondKey] = emailSender.attemptedKeys;
    expect(secondKey).toBe(firstKey);
  });

  it('replays a saved html-only request exactly as stored, without adding text', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    const prepared = await onlyRow();
    const historical = {
      payload: { kind: 'invitation.ministry', to: memberEmail() },
      locale: 'en',
      request: {
        from: 'Church <old@church.test>',
        to: memberEmail(),
        subject: 'Saved before plain text existed',
        html: '<p>Saved body</p>',
      },
    };
    await testDb
      .update(outboxMessage)
      .set({ emailRequest: historical })
      .where(eq(outboxMessage.id, prepared.id));
    advanceClockFromFirstAttempt({ ms: backoffCapMinutes * 60_000 });

    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered).toEqual([historical]);
    expect(emailSender.attemptedKeys).toEqual([
      `outbox-message/${prepared.id}`,
      `outbox-message/${prepared.id}`,
    ]);
    expect(await onlyRow()).toMatchObject({
      emailFirstAttemptAt: new Date(firstAttempt),
      emailRequest: historical,
    });
  });

  it('captures one email when an ambiguous attempt is replayed', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'after-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    advanceClockFromFirstAttempt({ ms: backoffCapMinutes * 60_000 });

    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.attemptedKeys).toHaveLength(2);
    expect(emailSender.delivered).toHaveLength(1);
    expect(await onlyRow()).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('suppresses a replay of an email the provider already confirmed', async () => {
    await mintFor({ email: memberEmail() });
    await buildDrainer({
      emailSender: new CaptureEmailSender({ appName: 'Church' }),
    }).drainOnce({
      limit: 10,
    });
    const delivered = await onlyRow();
    expect(delivered.emailDeliveredAt).toEqual(new Date(firstAttempt));
    // Replay the same row, as a later channel's retry would.
    await testDb
      .update(outboxMessage)
      .set({ status: 'pending' })
      .where(eq(outboxMessage.id, delivered.id));

    // A fresh adapter cannot deduplicate on its own: only the receipt can.
    const replaySender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender: replaySender }).drainOnce({
      limit: 10,
    });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(replaySender.delivered).toHaveLength(0);
    expect(await onlyRow()).toMatchObject({ status: 'sent' });
  });

  it('fails terminally once retryable failures exhaust the configured attempts', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    const drainer = buildDrainer({ emailSender });
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      emailSender.queueFailure({ mode: 'before-provider', retryable: true });
      advanceClockFromFirstAttempt({
        ms: (attempt - 1) * backoffCapMinutes * 60_000,
      });
      await drainer.drainOnce({ limit: 10 });
    }

    expect(await onlyRow()).toMatchObject({
      status: 'failed',
      attempts: maxAttempts,
    });
    expect(new Set(emailSender.attemptedKeys).size).toBe(1);
  });

  it('fails terminally on a non-retryable provider error, such as a payload mismatch', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: false });

    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(await onlyRow()).toMatchObject({ status: 'failed', attempts: 1 });
  });

  it('retries an ambiguous attempt just inside the retention window', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'after-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    advanceClockFromFirstAttempt({ ms: emailIdempotencyRetentionMs - 1 });

    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.attemptedKeys).toHaveLength(2);
    expect(await onlyRow()).toMatchObject({ status: 'sent' });
  });

  it('refuses an ambiguous attempt at the retention boundary, without a new key', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'after-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    advanceClockFromFirstAttempt({ ms: emailIdempotencyRetentionMs });

    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.attemptedKeys).toHaveLength(1);
    expect(emailSender.delivered).toHaveLength(1);
    expect(await onlyRow()).toMatchObject({
      status: 'failed',
      lastError: expect.stringContaining('retention'),
    });
  });

  it('reclaims a row stranded in processing past the lease and replays it under the same key', async () => {
    await mintFor({ email: memberEmail() });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    // Crash between send and record: the provider has the email, the row
    // still says processing with no receipt.
    await testDb.update(outboxMessage).set({
      status: 'processing',
      attempts: 0,
      sentAt: null,
      emailConfirmedDestinations: [],
      channelOutcomes: {},
      emailDeliveredAt: null,
      claimedAt: new Date(firstAttempt),
    });

    expect((await drainer.drainOnce({ limit: 10 })).claimed).toBe(0);
    advanceClockFromFirstAttempt({ ms: appConfig.outbox.processingLeaseMs });
    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.attemptedKeys).toHaveLength(2);
    expect(new Set(emailSender.attemptedKeys).size).toBe(1);
    expect(await onlyRow()).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('keeps delivering the other claimed rows when one delivery fails', async () => {
    await mintFor({ email: memberEmail() });
    await mintFor({ email: 'outsider@example.com' });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: false });

    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(emailSender.delivered).toHaveLength(1);
  });
});

describe('DbOutboxDrainer — development/staging email delivery mode (ticket #884, integration)', () => {
  const firstAttempt = '2026-11-02T12:00:00.000Z' as Instant;
  const { backoffCapMinutes, maxAttempts } = appConfig.outbox;
  // The chained path (no User) is drained directly; a Church Member's N1 goes
  // through the Notifier's email sink. Both must honour the frozen mode.
  const newcomer = 'newcomer@fixture.test';
  const memberEmail = () => `${fixture.memberNoVolunteerA}@fixture.test`;

  beforeEach(() => {
    setTestClock({ instant: firstAttempt });
  });

  afterEach(() => {
    resetClock();
    vi.restoreAllMocks();
  });

  interface SetModeInput {
    value: unknown;
  }

  /** What an operator does: edit the row directly in the database. */
  async function setMode({ value }: SetModeInput): Promise<void> {
    await testDb
      .insert(runtimeConfiguration)
      .values({ code: 'email_delivery_mode', value })
      .onConflictDoUpdate({
        target: runtimeConfiguration.code,
        set: { value },
      });
  }

  interface Destinations {
    mailpit: FlakyEmailSender;
    resend: FlakyEmailSender;
    emailSender: DeliveryModeEmailSender;
  }

  /** A freshly built sender, as after a restart. */
  function destinations(): Destinations {
    const mailpit = new FlakyEmailSender({ appName: 'Church' });
    const resend = new FlakyEmailSender({ appName: 'Church' });
    const emailSender = new DeliveryModeEmailSender({
      mailpit,
      resend,
      runtimeConfiguration: new DrizzleRuntimeConfigurationRepository({
        db: testDb,
      }),
    });
    return { mailpit, resend, emailSender };
  }

  interface MintBothInput {
    emails?: string[];
  }

  async function mintBoth({ emails }: MintBothInput = {}): Promise<void> {
    for (const email of emails ?? [newcomer, memberEmail()]) {
      await mintInvitation({ email });
    }
  }

  interface MintInvitationForInput {
    email: string;
  }

  async function mintInvitation({
    email,
  }: MintInvitationForInput): Promise<void> {
    await mintOrStore({ email });
  }

  function advanceToRetry(): void {
    setTestClock({
      instant: addMilliseconds({
        instant: firstAttempt,
        milliseconds: backoffCapMinutes * 60_000 * maxAttempts,
      }),
    });
  }

  it.each([
    ['mailpit', 2, 0],
    ['resend', 0, 2],
    ['both', 2, 2],
  ] as const)('delivers queued email in %s mode to the chosen destinations', async (mode, mailpitCount, resendCount) => {
    await setMode({ value: mode });
    await mintBoth();
    const { mailpit, resend, emailSender } = destinations();

    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 2, sent: 2, failed: 0 });
    expect(mailpit.delivered).toHaveLength(mailpitCount);
    expect(resend.delivered).toHaveLength(resendCount);
  });

  it('keeps the mode chosen at creation across an edit and a restart: an old Mailpit backlog never reaches real recipients', async () => {
    await setMode({ value: 'mailpit' });
    await mintBoth();
    await setMode({ value: 'resend' });
    const { mailpit, resend, emailSender } = destinations();

    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(mailpit.delivered).toHaveLength(2);
    expect(resend.delivered).toHaveLength(0);
    const rows = await testDb.select().from(outboxMessage);
    expect(rows.map((row) => row.emailDeliveryMode)).toEqual([
      'mailpit',
      'mailpit',
    ]);
  });

  it.each([
    ['missing', undefined],
    ['invalid', 'real-email-please'],
  ])('a %s setting delivers to Mailpit only and logs a safe diagnostic', async (_label, value) => {
    if (value !== undefined) await setMode({ value });
    await mintBoth();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { mailpit, resend, emailSender } = destinations();

    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(mailpit.delivered).toHaveLength(2);
    expect(resend.delivered).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('email_delivery_mode'),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('real-email-please');
  });

  it('routes an older pending row, written before the mode existed, to Mailpit only', async () => {
    await setMode({ value: 'resend' });
    await mintBoth();
    // Rows enqueued before this column existed carry no frozen mode.
    await testDb.update(outboxMessage).set({ emailDeliveryMode: null });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { mailpit, resend, emailSender } = destinations();

    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(mailpit.delivered).toHaveLength(2);
    expect(resend.delivered).toHaveLength(0);
  });

  it('in both mode retries only the unconfirmed destination, under the same Resend key', async () => {
    await setMode({ value: 'both' });
    await mintBoth();
    const { mailpit, resend, emailSender } = destinations();
    resend.queueFailure({ mode: 'before-provider', retryable: true });
    resend.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });

    await drainer.drainOnce({ limit: 10 });
    const pending = await testDb.select().from(outboxMessage);
    expect(pending).toEqual([
      expect.objectContaining({
        status: 'pending',
        emailConfirmedDestinations: ['mailpit'],
        emailDeliveredAt: null,
      }),
      expect.objectContaining({
        status: 'pending',
        emailConfirmedDestinations: ['mailpit'],
        emailDeliveredAt: null,
      }),
    ]);

    advanceToRetry();
    const retried = await drainer.drainOnce({ limit: 10 });

    expect(retried).toEqual({ claimed: 2, sent: 2, failed: 0 });
    expect(mailpit.delivered).toHaveLength(2);
    expect(resend.delivered).toHaveLength(2);
    expect(new Set(resend.attemptedKeys).size).toBe(2);
    expect(resend.attemptedKeys).toHaveLength(4);
    const sent = await testDb.select().from(outboxMessage);
    for (const row of sent) {
      expect(row).toMatchObject({ status: 'sent' });
      expect([...row.emailConfirmedDestinations].sort()).toEqual([
        'mailpit',
        'resend',
      ]);
    }
  });

  it('accepts a duplicate Mailpit capture after an uncertain SMTP send', async () => {
    await setMode({ value: 'both' });
    await mintBoth({ emails: [newcomer] });
    const { mailpit, resend, emailSender } = destinations();
    // SMTP accepted the message but the reply was lost: unconfirmed.
    mailpit.queueFailure({ mode: 'after-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    advanceToRetry();

    await drainer.drainOnce({ limit: 10 });

    expect(resend.attemptedKeys).toHaveLength(1);
    expect(mailpit.attemptedKeys).toHaveLength(2);
  });

  it('fails the enqueue, writing nothing, when the configuration cannot be read', async () => {
    await testDb.execute(
      sql`ALTER TABLE runtime_configuration RENAME TO runtime_configuration_unavailable`,
    );
    try {
      await expect(mintInvitation({ email: newcomer })).rejects.toThrow();
    } finally {
      await testDb.execute(
        sql`ALTER TABLE runtime_configuration_unavailable RENAME TO runtime_configuration`,
      );
    }
    expect(await testDb.select().from(outboxMessage)).toHaveLength(0);
    expect(await testDb.select().from(ministryInvitation)).toHaveLength(0);
  });
});

describe('Volunteer Transfer digests through the Notifier (ticket #623, integration)', () => {
  // Deliberately in the past relative to the drainer's real-clock claim
  // filter (`scheduledFor <= now()`) — the transfer's own business rules
  // (invitation expiry, event time block-start cutoff) only compare against this
  // fixture's own timestamps, never the real wall clock.
  const COMMIT = new Date('2024-01-15T12:00:00.000Z');
  const CORRELATION_ID = 'drain-transfer-corr-0001';
  const ptBR = { locale: 'pt-BR' } as const;
  const securityLogRepository = new DrizzleSecurityLogRepository({
    db: testDb,
  });
  const identityGateway = {
    verifyPassword: async () => true,
  } as unknown as RedemptionIdentityGateway;

  function transferManager(
    transferNotifications: IChurchNotifications = notifications,
  ): DbVolunteerTransferManager {
    return new DbVolunteerTransferManager({
      churchRepository,
      identityGateway,
      invitationRepository: ministryInvitationRepository,
      notifications: transferNotifications,
      securityLogRepository,
      unitOfWork,
      volunteerRepository,
      volunteerTransferRepository,
      availabilityOpener: buildDrizzleAvailabilityOpener({ db: testDb }),
    });
  }

  async function seedWithdrawnAssignment(): Promise<void> {
    const churchId = fixture.churchB.id;
    const cycle = await buildCycle({
      db: testDb,
      churchId,
      name: 'Transfer Cycle',
      startDate: parseCalendarDay({ value: '2024-01-01' }),
      endDate: parseCalendarDay({ value: '2024-02-01' }),
      state: 'draft',
    });
    const transferEvent = await buildEvent({
      db: testDb,
      churchId,
      cycleId: cycle.id,
      title: 'Transfer Sunday',
      start: fromDate({ date: new Date(COMMIT.getTime() - 3_600_000) }),
      end: fromDate({ date: new Date(COMMIT.getTime() + 24 * 3_600_000) }),
      status: 'draft',
    });
    const participation = await buildMinistryParticipation({
      db: testDb,
      churchId,
      ministryId: fixture.ministryInB,
      eventId: transferEvent.id,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    const start = fromDate({ date: new Date(COMMIT.getTime() + 3_600_000) });
    const end = fromDate({ date: new Date(COMMIT.getTime() + 2 * 3_600_000) });
    const booked = await buildAssignedShift({
      db: testDb,
      churchId,
      eventId: transferEvent.id,
      participationId: participation.id,
      volunteerId: fixture.dualMemberABVolunteerInB,
      roleId: fixture.roleInMinistryInB,
      start,
      end,
      status: 'pending',
    });
    // The Shift is 13:15–13:45 UTC inside its 13:00–14:00 EventTimeBlock.
    await testDb
      .update(shift)
      .set({
        startTime: new Date('2024-01-15T13:15:00Z'),
        endTime: new Date('2024-01-15T13:45:00Z'),
      })
      .where(eq(shift.id, booked.shift.id));
    const lobby = await buildSector({
      db: testDb,
      churchId,
      ministryId: fixture.ministryInB,
      name: 'Lobby & <door>',
    });
    await testDb
      .update(shiftRequirement)
      .set({ sectorId: lobby.id })
      .where(eq(shiftRequirement.id, booked.assignment.shiftRequirementId));
    await testDb
      .update(church)
      .set({ timezone: 'America/Sao_Paulo' })
      .where(eq(church.id, churchId));
  }

  const roleInBName = async () => {
    const [row] = await testDb
      .select({ name: role.name })
      .from(role)
      .where(eq(role.id, fixture.roleInMinistryInB));
    return row?.name ?? '';
  };

  async function seedPendingInvitationInChurchA(): Promise<string> {
    const [invitation] = await testDb
      .insert(ministryInvitation)
      .values({
        churchId: fixture.churchA.id,
        ministryId: fixture.ministryOneA,
        inviteeUserId: fixture.dualMemberAB,
        ministryAccessLevel: 'volunteer',
        inviterId: fixture.adminA,
        expiresAt: new Date('2026-12-01T00:00:00Z'),
      })
      .returning({ id: ministryInvitation.id });
    return invitation?.id ?? '';
  }

  /** A Church B member who leads `ministryInB`. */
  async function addChurchBLeader(userId: string): Promise<void> {
    await buildUser({
      db: testDb,
      id: userId,
      name: userId,
      email: `${userId}@fixture.test`,
    });
    await buildChurchMembership({
      db: testDb,
      churchId: fixture.churchB.id,
      userId,
      accessLevel: 'member',
    });
    await leadMinistryInB(userId);
  }

  async function leadMinistryInB(userId: string): Promise<void> {
    const leaderVolunteer = await buildVolunteer({
      db: testDb,
      churchId: fixture.churchB.id,
      userId,
    });
    await buildMinistryMembership({
      db: testDb,
      churchId: fixture.churchB.id,
      volunteerId: leaderVolunteer.id,
      ministryId: fixture.ministryInB,
      ministryAccessLevel: 'leader',
      roleIds: [],
      teams: [],
    });
  }

  async function confirmTransfer(
    manager: DbVolunteerTransferManager = transferManager(),
  ) {
    await seedWithdrawnAssignment();
    const invitationId = await seedPendingInvitationInChurchA();
    return manager.confirmTransfer({
      ministryInvitationId: MinistryInvitationId.from(invitationId),
      userId: UserId.from(fixture.dualMemberAB),
      destinationChurchName: fixture.churchA.name,
      password: 'unused by the stub gateway',
      idempotencyKey: CORRELATION_ID,
      now: COMMIT,
    });
  }

  function drain(emailSender: CaptureEmailSender) {
    return buildDrainer({ emailSender }).drainOnce({ limit: 10 });
  }

  const outboxRows = () =>
    testDb
      .select()
      .from(outboxMessage)
      .where(eq(outboxMessage.kind, 'notification'));

  const ministryInBName = async () => {
    const [row] = await testDb
      .select({ name: ministry.name })
      .from(ministry)
      .where(eq(ministry.id, fixture.ministryInB));
    return row?.name ?? '';
  };

  it('sends each remaining leader one private, translated digest naming the Volunteer and withdrawn Assignment, never the destination Church', async () => {
    await leadMinistryInB(fixture.adminB);
    const secondLeader = 'fixture-second-leader-b';
    await addChurchBLeader(secondLeader);

    expect((await confirmTransfer()).kind).toBe('transferred');
    const rows = await outboxRows();
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'transfer_ministry_digest',
          to: { userId: fixture.adminB, churchId: fixture.churchB.id },
          data: {
            ministryId: fixture.ministryInB,
            volunteerId: fixture.dualMemberABVolunteerInB,
            transferCorrelationId: CORRELATION_ID,
            churchLogoUrl: null,
            churchAccent: null,
          },
        }),
        expect.objectContaining({
          to: { userId: secondLeader, churchId: fixture.churchB.id },
        }),
      ]),
    );

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    expect(await drain(emailSender)).toEqual({
      claimed: 2,
      sent: 2,
      failed: 0,
    });

    const ministryName = await ministryInBName();
    expect(
      emailSender.delivered.map(({ request }) => request.to).sort(),
    ).toEqual([
      [`${fixture.adminB}@fixture.test`],
      [`${secondLeader}@fixture.test`],
    ]);
    // São Paulo is UTC−3: the actual Shift, not its EventTimeBlock.
    const shiftLine = `seg 15 jan · 10:15–10:45 · Transfer Sunday · ${await roleInBName()} · Lobby & <door>`;
    const greetings = emailSender.delivered.map(
      ({ request }) => (request.text ?? '').split('\n\n')[1],
    );
    expect(greetings.sort()).toEqual(
      [
        m.email_greeting_notification({ firstName: 'Fixture' }, ptBR),
        m.email_greeting_notification({ firstName: secondLeader }, ptBR),
      ].sort(),
    );
    for (const email of emailSender.delivered) {
      expect(email).toMatchObject({
        locale: 'pt-BR',
        payload: {
          kind: 'transfer.ministry-digest',
          churchName: fixture.churchB.name,
          churchTimezone: 'America/Sao_Paulo',
          volunteerName: 'Fixture Dual Member AB',
          ministryName,
          actionUrl: 'https://app.test/app/schedules',
        },
        request: {
          from: expect.stringContaining(`"${fixture.churchB.name}" <`),
          subject: m.email_transfer_digest_subject(
            { volunteerName: 'Fixture Dual Member AB', ministryName },
            ptBR,
          ),
        },
      });
      expect(email.request.text).toContain(`- ${shiftLine}`);
      expect(email.request.text).toContain(
        m.email_transfer_digest_timezone(
          { timeZone: 'America/Sao_Paulo' },
          ptBR,
        ),
      );
      expect(email.request.text).toContain(
        `${m.email_transfer_digest_action({}, ptBR)}: https://app.test/app/schedules`,
      );
      expect(email.request.text).toContain(
        m.email_footer_membership({ churchName: fixture.churchB.name }, ptBR),
      );
      expect(email.request.html).toContain('Lobby &amp; &lt;door&gt;');
      expect(email.request.text).not.toContain(
        m.email_transfer_leaderless_body({ ministryName }, ptBR),
      );
      // The digest never names the destination Church (spec §8.8).
      expect(JSON.stringify(email)).not.toContain(fixture.churchA.name);
    }
    // Email-only kind: the inbox skips it and stores nothing.
    expect(await testDb.select().from(notification)).toHaveLength(0);
    for (const row of await outboxRows()) {
      expect(row).toMatchObject({
        status: 'sent',
        channelOutcomes: { email: 'delivered', inbox: 'skipped' },
      });
    }
  });

  it("escalates to ChurchAdmins when the departing Volunteer was the Ministry's last active leader", async () => {
    await testDb
      .update(ministryMembership)
      .set({ ministryAccessLevel: 'leader' })
      .where(eq(ministryMembership.id, fixture.dualMemberABMembershipInB));

    await confirmTransfer();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await drain(emailSender);

    const [row] = await outboxRows();
    expect(row?.payload).toMatchObject({
      kind: 'transfer_leaderless_ministry',
      to: { userId: fixture.adminB },
    });
    expect(emailSender.delivered).toHaveLength(1);
    expect(emailSender.delivered[0]).toMatchObject({
      payload: { kind: 'transfer.leaderless-ministry' },
      request: {
        to: [`${fixture.adminB}@fixture.test`],
        subject: m.email_transfer_digest_subject(
          {
            volunteerName: 'Fixture Dual Member AB',
            ministryName: await ministryInBName(),
          },
          ptBR,
        ),
      },
    });
    expect(emailSender.delivered[0]?.request.text).toContain(
      m.email_transfer_leaderless_body(
        { ministryName: await ministryInBName() },
        ptBR,
      ),
    );
    expect(await testDb.select().from(notification)).toHaveLength(0);
  });

  it('does not escalate a routine departure — a plain member leaving an already-leaderless Ministry notifies no one', async () => {
    await confirmTransfer();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await drain(emailSender);

    expect(await outboxRows()).toHaveLength(0);
    expect(emailSender.delivered).toHaveLength(0);
  });

  it('skips a recipient whose Church Membership ended before delivery', async () => {
    await leadMinistryInB(fixture.adminB);
    await confirmTransfer();
    await testDb
      .delete(churchMember)
      .where(
        and(
          eq(churchMember.organizationId, fixture.churchB.id),
          eq(churchMember.userId, fixture.adminB),
        ),
      );

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await drain(emailSender);

    expect(emailSender.delivered).toHaveLength(0);
    const [row] = await outboxRows();
    expect(row).toMatchObject({
      status: 'sent',
      channelOutcomes: { email: 'skipped', inbox: 'skipped' },
    });
  });

  it('skips a row whose frozen facts predate the required fields instead of rendering undefined', async () => {
    await leadMinistryInB(fixture.adminB);
    await confirmTransfer();
    // The shape frozen before the layout: no recipient name, no Shift Sector or end.
    const oldFacts = {
      churchName: 'Church B',
      churchTimezone: 'UTC',
      ministryName: 'Ministry',
      volunteerName: 'Volunteer',
      withdrawnAssignments: [
        { startsAt: '2024-01-15T13:30:00.000Z', eventTitle: 'Sunday' },
      ],
    };
    for (const row of await outboxRows()) {
      await testDb
        .update(outboxMessage)
        .set({ payload: { ...(row.payload as object), facts: oldFacts } })
        .where(eq(outboxMessage.id, row.id));
    }

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await drain(emailSender);

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    for (const row of await outboxRows()) {
      expect(row).toMatchObject({
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      });
    }
  });

  it('keeps the recipients fixed at the transfer: a leader added before delivery is not notified', async () => {
    await leadMinistryInB(fixture.adminB);
    await confirmTransfer();
    await addChurchBLeader('fixture-late-leader-b');

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await drain(emailSender);

    expect(emailSender.delivered.map(({ request }) => request.to)).toEqual([
      [`${fixture.adminB}@fixture.test`],
    ]);
  });

  it('says no Shifts were withdrawn when the departure vacated none', async () => {
    await leadMinistryInB(fixture.adminB);
    const invitationId = await seedPendingInvitationInChurchA();
    await transferManager().confirmTransfer({
      ministryInvitationId: MinistryInvitationId.from(invitationId),
      userId: UserId.from(fixture.dualMemberAB),
      destinationChurchName: fixture.churchA.name,
      password: 'unused by the stub gateway',
      idempotencyKey: CORRELATION_ID,
      now: COMMIT,
    });
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await drain(emailSender);

    expect(emailSender.delivered).toHaveLength(1);
    expect(emailSender.delivered[0]?.request.text).toContain(
      m.email_transfer_digest_no_assignments({}, ptBR),
    );
    expect(emailSender.delivered[0]?.request.text).not.toContain('\n- ');
  });

  it('resends the frozen digest after the Church and Shift change, under the same key', async () => {
    await leadMinistryInB(fixture.adminB);
    await confirmTransfer();
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    const [stored] = await outboxRows();
    await testDb
      .update(church)
      .set({ timezone: 'UTC' })
      .where(eq(church.id, fixture.churchB.id));
    await testDb
      .update(shift)
      .set({ startTime: new Date('2024-01-15T13:30:00Z') })
      .where(eq(shift.churchId, fixture.churchB.id));
    await testDb
      .update(outboxMessage)
      .set({ scheduledFor: new Date(0) })
      .where(eq(outboxMessage.id, stored?.id ?? ''));

    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(1);
    expect(emailSender.delivered[0]).toEqual(stored?.emailRequest);
    expect(emailSender.delivered[0]?.request.text).toContain('10:15–10:45');
    const [firstKey, secondKey] = emailSender.attemptedKeys;
    expect(secondKey).toBe(firstKey);
  });

  it('rolls the digests back with the transfer when the transaction fails', async () => {
    await leadMinistryInB(fixture.adminB);
    const failingNotifications: IChurchNotifications = {
      async enqueue(input) {
        await notifications.enqueue(input);
        throw new Error('fail after enqueue');
      },
    };

    await expect(
      confirmTransfer(transferManager(failingNotifications)),
    ).rejects.toThrow('fail after enqueue');

    expect(await testDb.select().from(outboxMessage)).toHaveLength(0);
    const [departing] = await testDb
      .select({ leftAt: volunteerTable.leftAt })
      .from(volunteerTable)
      .where(eq(volunteerTable.id, fixture.dualMemberABVolunteerInB));
    expect(departing?.leftAt).toBeNull();
  });
});

describe('Ministry Invitation Notification through email and inbox (ticket #621, integration)', () => {
  const start = '2026-11-02T12:00:00.000Z' as Instant;
  const { backoffCapMinutes, maxAttempts } = appConfig.outbox;

  beforeEach(() => {
    setTestClock({ instant: start });
  });

  afterEach(() => {
    resetClock();
  });

  const churchId = () => ChurchId.from(fixture.churchA.id);
  const member = () => UserId.from(fixture.memberNoVolunteerA);

  async function inviteMember(): Promise<string> {
    const invitation = await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    return invitation.id;
  }

  interface DrainerForInput {
    emailSender: CaptureEmailSender;
    config?: AppConfig;
    inboxRepository?: NotificationRepository;
  }

  function drainerFor({
    emailSender,
    config = appConfig,
    inboxRepository,
  }: DrainerForInput): DbOutboxDrainer {
    return new DbOutboxDrainer({
      outboxRepository,
      invitationRepository: ministryInvitationRepository,
      churchRepository,
      ministryRepository,
      roleRepository,
      membershipRepository,
      volunteerTransferRepository,
      emailSender,
      notifier: buildNotifier({ emailSender, config, inboxRepository }),
      schedulingFacts,
      unitOfWork,
      config,
      webBaseUrl: 'https://app.test',
      errorReporter: { report: () => undefined },
      tracing: new OtelTracing(),
    });
  }

  function advanceToRetry(): void {
    setTestClock({
      instant: addMilliseconds({
        instant: start,
        milliseconds: backoffCapMinutes * 60_000 * maxAttempts,
      }),
    });
  }

  const outboxRows = () => testDb.select().from(outboxMessage);
  const inboxRows = () =>
    testDb.select().from(notification).where(eq(notification.userId, member()));

  async function removeMembership(): Promise<void> {
    await testDb
      .delete(churchMember)
      .where(
        and(
          eq(churchMember.organizationId, fixture.churchA.id),
          eq(churchMember.userId, fixture.memberNoVolunteerA),
        ),
      );
  }

  /** Inbox repository whose next `create` calls throw. */
  class FlakyInboxRepository extends DrizzleNotificationRepository {
    failuresLeft = 0;

    override async create(input: CreateNotificationInput) {
      if (this.failuresLeft > 0) {
        this.failuresLeft -= 1;
        throw new Error('injected inbox failure');
      }
      return super.create(input);
    }
  }

  it('delivers one email and one inbox row from the committed mint, in the recipient locale', async () => {
    const ministryInvitationId = await inviteMember();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    const result = await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    const [ministryRow] = await testDb
      .select({ name: ministry.name })
      .from(ministry)
      .where(eq(ministry.id, fixture.ministryOneA));
    const ministryName = ministryRow?.name ?? '';
    expect(emailSender.delivered).toHaveLength(1);
    expect(emailSender.delivered[0]).toMatchObject({
      locale: 'pt-BR',
      request: {
        to: `${fixture.memberNoVolunteerA}@fixture.test`,
        subject: m.email_invitation_serve_title(
          { ministryName },
          { locale: 'pt-BR' },
        ),
      },
    });
    expect(emailSender.delivered[0]?.request.html).toContain(
      `/app/invitations/ministry/${ministryInvitationId}`,
    );
    const inbox = await inboxRows();
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      churchId: fixture.churchA.id,
      kind: 'ministry_invitation',
      data: expect.objectContaining({
        ministryInvitationId,
        ministryId: fixture.ministryOneA,
        ministryName,
      }),
    });
    const [row] = await outboxRows();
    expect(row).toMatchObject({
      status: 'sent',
      channelOutcomes: { email: 'delivered', inbox: 'delivered' },
    });
    expect(inbox[0]?.sourceOutboxId).toBe(row?.id);
  });

  interface FinalFactsFixture {
    inviterName: string;
    ministryName: string;
    churchName: string;
  }

  /** A non-UTC Church, a hostile inviter name and the names the notice cites. */
  async function finalFactsFixture(): Promise<FinalFactsFixture> {
    const inviterName = 'Ana <script>alert(1)</script> & Co';
    await testDb
      .update(userTable)
      .set({ name: inviterName })
      .where(eq(userTable.id, fixture.adminA));
    await testDb
      .update(church)
      .set({ timezone: 'America/Sao_Paulo' })
      .where(eq(church.id, fixture.churchA.id));
    const [row] = await testDb
      .select({ ministryName: ministry.name })
      .from(ministry)
      .where(eq(ministry.id, fixture.ministryOneA));
    if (!row) throw new Error('expected the fixture Ministry');
    return { inviterName, ...row, churchName: fixture.churchA.name };
  }

  it('N1 carries the inviter-led serve offer, Roles and Church-Timezone expiry on email and bell', async () => {
    // 02:00Z + 7 days is still the evening before in São Paulo.
    setTestClock({ instant: '2026-11-02T02:00:00.000Z' as Instant });
    const { inviterName, ministryName, churchName } = await finalFactsFixture();
    const ministryInvitationId = (
      await storeMemberInvitation({
        db: testDb,
        churchIdentity,
        churchId: churchId(),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.memberNoVolunteerA}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      })
    ).id;
    const [roleRow] = await testDb
      .select({ name: role.name })
      .from(role)
      .where(eq(role.id, fixture.roleInMinistryOneA));
    const roleName = roleRow?.name ?? '';
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    const pt = { locale: 'pt-BR' } as const;
    const [sent] = emailSender.delivered;
    const text = sent?.request.text ?? '';
    const html = sent?.request.html ?? '';
    expect(sent?.request.subject).toBe(
      m.email_invitation_serve_title({ ministryName }, pt),
    );
    expect(text).toContain(
      m.email_invitation_serve_body_inviter(
        { inviterName, ministryName, churchName },
        pt,
      ),
    );
    expect(text).toContain(m.email_invitation_roles({ roles: roleName }, pt));
    expect(text).toContain(
      m.email_invitation_expires({ expiresAt: '08/11/2026 23:00' }, pt),
    );
    expect(text).toContain(m.notification_ministry_invitation_action({}, pt));
    expect(text).toContain(
      `https://app.test/app/invitations/ministry/${ministryInvitationId}`,
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain(
      'Ana &lt;script&gt;alert(1)&lt;/script&gt; &amp; Co',
    );

    const [inbox] = await inboxRows();
    expect(inbox?.data).toEqual({
      ministryInvitationId,
      ministryId: fixture.ministryOneA,
      ministryName,
      churchName,
      churchLogoUrl: null,
      churchAccent: null,
      churchTimezone: 'America/Sao_Paulo',
      inviterName,
      ministryAccessLevel: 'volunteer',
      roleNames: [roleName],
      expiresAt: '2026-11-09T02:00:00.000Z',
    });
  });

  it('N1 offers a zero-Role leader the lead wording without a Roles line', async () => {
    const { inviterName, ministryName, churchName } = await finalFactsFixture();
    await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    const pt = { locale: 'pt-BR' } as const;
    const request = emailSender.delivered[0]?.request;
    expect(request?.subject).toBe(
      m.email_invitation_lead_title({ ministryName }, pt),
    );
    expect(request?.text).toContain(
      m.email_invitation_lead_body_inviter(
        { inviterName, ministryName, churchName },
        pt,
      ),
    );
    expect(request?.text).not.toContain(
      m.email_invitation_roles({ roles: '' }, pt).trim(),
    );
    expect((await inboxRows())[0]?.data).toMatchObject({
      ministryAccessLevel: 'leader',
      roleNames: [],
    });
  });

  it('skips and logs an old unprepared row whose frozen facts lack the inviter', async () => {
    const ministryInvitationId = await inviteMember();
    // The facts shape frozen before the inviter joined them.
    const oldFacts = {
      ministryInvitationId,
      ministryId: fixture.ministryOneA,
      ministryName: 'Ministry',
      churchName: 'Church A',
      churchTimezone: 'UTC',
      ministryAccessLevel: 'volunteer',
      roleNames: [],
      expiresAt: '2026-11-09T12:00:00.000Z',
      redemptionUrl: `https://app.test/app/invitations/ministry/${ministryInvitationId}`,
    };
    const [row] = await outboxRows();
    if (!row) throw new Error('expected the N1 row');
    await testDb
      .update(outboxMessage)
      .set({ payload: { ...(row.payload as object), facts: oldFacts } })
      .where(eq(outboxMessage.id, row.id));
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    const result = await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(result.failed).toBe(0);
    expect(emailSender.delivered).toHaveLength(0);
    expect(await inboxRows()).toHaveLength(0);
    expect(await outboxRows()).toMatchObject([
      {
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      },
    ]);
  });

  it('replays an already-prepared N1 email byte-for-byte after the inviter, Ministry and locale change', async () => {
    await inviteMember();
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'after-provider', retryable: true });
    await drainerFor({ emailSender }).drainOnce({ limit: 10 });
    const [prepared] = await outboxRows();
    const saved = prepared?.emailRequest as { request: unknown } | null;
    expect(saved).toBeTruthy();

    await testDb
      .update(userTable)
      .set({ name: 'Renamed Inviter' })
      .where(eq(userTable.id, fixture.adminA));
    await testDb
      .update(ministry)
      .set({ name: 'Renamed Ministry' })
      .where(eq(ministry.id, fixture.ministryOneA));
    advanceToRetry();
    await drainerFor({
      emailSender,
      config: { ...appConfig, defaultLocale: 'en' },
    }).drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(1);
    expect(new Set(emailSender.attemptedKeys).size).toBe(1);
    expect(emailSender.delivered[0]?.request).toEqual(saved?.request);
    const [replayed] = await outboxRows();
    expect(replayed?.emailRequest).toEqual(saved);
  });

  it('a resend is a new Notification: a second row, email and inbox entry', async () => {
    const ministryInvitationId = await inviteMember();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const drainer = drainerFor({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    advanceToRetry();

    await manager.resend({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: MinistryInvitationId.from(ministryInvitationId),
      callerId: UserId.from(fixture.adminA),
    });
    await drainer.drainOnce({ limit: 10 });

    expect(await outboxRows()).toHaveLength(2);
    expect(emailSender.delivered).toHaveLength(2);
    expect(await inboxRows()).toHaveLength(2);
  });

  it('a rolled-back change writes neither the invitation nor its Notification', async () => {
    await expect(
      unitOfWork.run(async (tx) => {
        const invitation = await ministryInvitationRepository.create({
          churchId: churchId(),
          ministryId: MinistryId.from(fixture.ministryOneA),
          ministryAccessLevel: 'volunteer',
          inviterId: UserId.from(fixture.adminA),
          inviteeUserId: member(),
          roleIds: [],
          expiresAt: new Date('2026-12-01T00:00:00Z'),
          tx,
        });
        await notifications.enqueue({
          tx,
          kind: 'ministry_invitation',
          to: [{ userId: member(), churchId: churchId() }],
          data: { ministryInvitationId: invitation.id },
        });
        throw new Error('deliberate rollback');
      }),
    ).rejects.toThrow('deliberate rollback');

    expect(await testDb.select().from(ministryInvitation)).toHaveLength(0);
    expect(await outboxRows()).toHaveLength(0);
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    expect(await drainerFor({ emailSender }).drainOnce({ limit: 10 })).toEqual({
      claimed: 0,
      sent: 0,
      failed: 0,
    });
  });

  it('enqueues one row per recipient deduplicated by User within Church, and nothing for no recipients', async () => {
    const ministryInvitationId = await inviteMember();
    await testDb.delete(outboxMessage);
    const admin = UserId.from(fixture.adminA);

    await unitOfWork.run(async (tx) => {
      await notifications.enqueue({
        tx,
        kind: 'ministry_invitation',
        to: [
          { userId: member(), churchId: churchId() },
          { userId: admin, churchId: churchId() },
          { userId: member(), churchId: churchId() },
        ],
        data: { ministryInvitationId },
      });
      await notifications.enqueue({
        tx,
        kind: 'ministry_invitation',
        to: [],
        data: { ministryInvitationId },
      });
    });

    const rows = await outboxRows();
    expect(rows.map((row) => row.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: { userId: member(), churchId: churchId() },
        }),
        expect.objectContaining({
          to: { userId: admin, churchId: churchId() },
        }),
      ]),
    );
    expect(rows).toHaveLength(2);
  });

  it('rejects data that does not match the kind before writing anything', async () => {
    await expect(
      unitOfWork.run((tx) =>
        notifications.enqueue({
          tx,
          kind: 'ministry_invitation',
          to: [{ userId: member(), churchId: churchId() }],
          data: { ministryInvitationId: 'not-a-uuid' },
        }),
      ),
    ).rejects.toThrow();
    expect(await outboxRows()).toHaveLength(0);
  });

  it('inbox fails, email succeeds: the retry writes the inbox row and never resends the email', async () => {
    await inviteMember();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const inboxRepository = new FlakyInboxRepository({ db: testDb });
    inboxRepository.failuresLeft = 1;
    const drainer = drainerFor({ emailSender, inboxRepository });

    await drainer.drainOnce({ limit: 10 });
    expect(await outboxRows()).toMatchObject([
      { status: 'pending', channelOutcomes: { email: 'delivered' } },
    ]);
    expect(await inboxRows()).toHaveLength(0);

    advanceToRetry();
    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered).toHaveLength(1);
    expect(await inboxRows()).toHaveLength(1);
  });

  it('email fails, inbox succeeds: the retry sends one email and keeps the one inbox row and its read state', async () => {
    await inviteMember();
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'after-provider', retryable: true });
    const drainer = drainerFor({ emailSender });

    await drainer.drainOnce({ limit: 10 });
    const [inboxRow] = await inboxRows();
    if (!inboxRow) throw new Error('expected an inbox row');
    await testDb
      .update(notification)
      .set({ readAt: new Date(start) })
      .where(eq(notification.id, inboxRow.id));
    // Replay the inbox sink too, as a lost settlement would.
    await testDb.update(outboxMessage).set({ channelOutcomes: {} });

    advanceToRetry();
    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered).toHaveLength(1);
    expect(new Set(emailSender.attemptedKeys).size).toBe(1);
    expect(await inboxRows()).toEqual([
      expect.objectContaining({ id: inboxRow.id, readAt: new Date(start) }),
    ]);
  });

  it('a terminal email failure fails the row without undoing the inbox delivery', async () => {
    const ministryInvitationId = await inviteMember();
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: false });

    const result = await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(await outboxRows()).toMatchObject([
      {
        status: 'failed',
        channelOutcomes: { email: 'failed', inbox: 'delivered' },
      },
    ]);
    expect(await inboxRows()).toHaveLength(1);
    expect(
      await manager.getDeliveryStatus({
        churchId: churchId(),
        ministryInvitationId: MinistryInvitationId.from(ministryInvitationId),
      }),
    ).toBe('failed');
  });

  it('a recipient who left the Church before the drain receives nothing on either channel', async () => {
    await inviteMember();
    await removeMembership();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    const result = await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered).toHaveLength(0);
    expect(await inboxRows()).toHaveLength(0);
    expect(await outboxRows()).toMatchObject([
      {
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      },
    ]);
  });

  it('a recipient who left before a retry gets no remaining delivery, even with a saved email', async () => {
    await inviteMember();
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = drainerFor({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    expect((await outboxRows())[0]?.emailRequest).not.toBeNull();

    await removeMembership();
    advanceToRetry();
    await drainer.drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(0);
    expect(emailSender.attemptedKeys).toHaveLength(1);
    expect(await outboxRows()).toMatchObject([
      {
        status: 'sent',
        channelOutcomes: { email: 'skipped', inbox: 'delivered' },
      },
    ]);
  });

  it('a retired Volunteer profile does not deny Church Membership', async () => {
    const volunteer = await buildVolunteer({
      db: testDb,
      churchId: fixture.churchA.id,
      userId: fixture.memberNoVolunteerA,
    });
    await testDb
      .update(volunteerTable)
      .set({ leftAt: new Date(start) })
      .where(eq(volunteerTable.id, volunteer.id));
    await inviteMember();
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(1);
    expect(await inboxRows()).toHaveLength(1);
  });

  it.each([
    { channel: 'email', emails: 0, inboxes: 1 },
    { channel: 'inbox', emails: 1, inboxes: 0 },
  ] as const)('a disabled $channel switch skips only that channel, settled without backfill', async ({
    channel,
    emails,
    inboxes,
  }) => {
    await inviteMember();
    const config: AppConfig = {
      ...appConfig,
      notifications: {
        ...appConfig.notifications,
        [channel]: { enabled: false },
      },
    };
    const emailSender = new CaptureEmailSender({ appName: 'Church' });

    await drainerFor({ emailSender, config }).drainOnce({ limit: 10 });
    // Re-enabling the channel later never backfills this row.
    await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(emailSender.delivered).toHaveLength(emails);
    expect(await inboxRows()).toHaveLength(inboxes);
    expect((await outboxRows())[0]).toMatchObject({
      status: 'sent',
      channelOutcomes: { [channel]: 'skipped' },
    });
  });

  it('two concurrent drains deliver one email and one inbox row', async () => {
    await inviteMember();
    const senderA = new CaptureEmailSender({ appName: 'Church' });
    const senderB = new CaptureEmailSender({ appName: 'Church' });

    await Promise.all([
      drainerFor({ emailSender: senderA }).drainOnce({ limit: 1 }),
      drainerFor({ emailSender: senderB }).drainOnce({ limit: 1 }),
    ]);

    expect(senderA.delivered.length + senderB.delivered.length).toBe(1);
    expect(await inboxRows()).toHaveLength(1);
  });

  it('keeps processing other rows after one row fails terminally', async () => {
    await inviteMember();
    // A second offer needs another Ministry: a repeat is refused as a duplicate.
    await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryTwoA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: false });

    const result = await drainerFor({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(emailSender.delivered).toHaveLength(1);
    expect(await inboxRows()).toHaveLength(2);
  });
});

describe('Admin Church Invitation T1 (Spec 15, integration)', () => {
  const churchId = () => ChurchId.from(fixture.churchA.id);
  const inviterId = () => UserId.from(fixture.adminA);

  async function inviteAdmin(email: string) {
    return manager.mintAdmin({
      churchId: churchId(),
      inviterId: inviterId(),
      email,
    });
  }

  async function ministryName(id: string) {
    const [row] = await testDb
      .select({ name: ministry.name })
      .from(ministry)
      .where(eq(ministry.id, id));
    return row?.name;
  }

  it('sends a standalone admin T1 with no Ministry, escaped, through the Church layout', async () => {
    const { churchInvitationId } = await inviteAdmin('new.admin@fixture.test');
    await testDb
      .update(organization)
      .set({ name: 'A & <B> Church' })
      .where(eq(organization.id, fixture.churchA.id));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.sent).toEqual([
      expect.objectContaining({
        kind: 'invitation.church-bootstrap',
        to: 'new.admin@fixture.test',
        churchName: 'A & <B> Church',
        ministryOffers: [],
        redemptionUrl: `https://app.test/invitations/church/${churchInvitationId}`,
      }),
    ]);
    const request = emailSender.delivered[0]?.request;
    const locale = appConfig.defaultLocale;
    const adminBody = m.email_invitation_admin_body(
      { churchName: 'A & <B> Church' },
      { locale },
    );
    expect(request?.text).toContain(adminBody);
    expect(request?.html).toContain('A &amp; &lt;B&gt; Church');
    expect(request?.html).not.toContain('<B>');
  });

  it('sends one T1 for an upgraded pair naming admin access and every retained Ministry offer', async () => {
    const email = 'pair@fixture.test';
    await manager.mint({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: inviterId(),
      email,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    await manager.mint({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryTwoA),
      inviterId: inviterId(),
      email,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
    // The pair's member-level T1s went out before the upgrade.
    await buildDrainer({
      emailSender: new CaptureEmailSender({ appName: 'Church' }),
    }).drainOnce({ limit: 10 });
    const { churchInvitationId, outcome } = await inviteAdmin(email);
    expect(outcome).toBe('upgraded');

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    const [one, two] = [
      await ministryName(fixture.ministryOneA),
      await ministryName(fixture.ministryTwoA),
    ];
    expect(emailSender.sent).toEqual([
      expect.objectContaining({
        kind: 'invitation.church-bootstrap',
        to: email,
        redemptionUrl: `https://app.test/invitations/church/${churchInvitationId}`,
        ministryOffers: [
          expect.objectContaining({
            ministryName: one,
            ministryAccessLevel: 'volunteer',
            roleNames: [expect.any(String)],
            inviterName: 'Fixture Admin A',
          }),
          {
            ministryName: two,
            ministryAccessLevel: 'leader',
            roleNames: [],
            inviterName: 'Fixture Admin A',
          },
        ],
      }),
    ]);
    const text = emailSender.delivered[0]?.request.text ?? '';
    const locale = appConfig.defaultLocale;
    const input = {
      churchName: fixture.churchA.name,
      inviterName: 'Fixture Admin A',
    };
    expect(text).toContain(
      m.email_invitation_admin_body(
        { churchName: input.churchName },
        { locale },
      ),
    );
    expect(text).toContain(
      m.email_invitation_serve_body_inviter(
        { ...input, ministryName: one ?? '' },
        { locale },
      ),
    );
    expect(text).toContain(
      m.email_invitation_lead_body_inviter(
        { ...input, ministryName: two ?? '' },
        { locale },
      ),
    );
  });

  it('supersedes the still-unsent member T1s on upgrade so the person gets one email', async () => {
    const email = 'one.email@fixture.test';
    for (const ministryId of [fixture.ministryOneA, fixture.ministryTwoA]) {
      await manager.mint({
        churchId: churchId(),
        ministryId: MinistryId.from(ministryId),
        inviterId: inviterId(),
        email,
        ministryAccessLevel: 'leader',
        roleIds: [],
      });
    }
    await inviteAdmin(email);

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.sent).toEqual([
      expect.objectContaining({ kind: 'invitation.church-bootstrap' }),
    ]);
    const chained = await testDb
      .select({ status: outboxMessage.status })
      .from(outboxMessage)
      .where(eq(outboxMessage.kind, 'invitation.chained'));
    expect(chained).toEqual([{ status: 'failed' }, { status: 'failed' }]);
  });

  it('fails terminally, sending nothing, once the offer is no longer pending', async () => {
    const { churchInvitationId } = await inviteAdmin('closed@fixture.test');
    await testDb
      .update(churchInvitation)
      .set({ status: 'canceled' })
      .where(eq(churchInvitation.id, churchInvitationId));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(emailSender.sent).toHaveLength(0);
  });

  it('never emails first-admin provisioning, which stays print-only', async () => {
    await provisionChurch({
      db: testDb,
      churchName: 'Provisioned Church',
      churchSlug: `provisioned-${crypto.randomUUID().slice(0, 8)}`,
      adminEmail: 'first.admin@provisioned.test',
      operatorUserId: fixture.adminA,
      reportRedemptionPath: false,
    });

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 0, sent: 0, failed: 0 });
    expect(await testDb.select().from(outboxMessage)).toEqual([]);
  });

  it('replays the saved admin T1 unchanged after the Church is renamed', async () => {
    await inviteAdmin('retry.admin@fixture.test');
    const emailSender = new FlakyEmailSender({ appName: 'Church' });
    emailSender.queueFailure({ mode: 'before-provider', retryable: true });
    const drainer = buildDrainer({ emailSender });
    await drainer.drainOnce({ limit: 10 });
    await testDb
      .update(organization)
      .set({ name: 'Renamed Church' })
      .where(eq(organization.id, fixture.churchA.id));
    await testDb.update(outboxMessage).set({ scheduledFor: new Date(0) });

    const result = await drainer.drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.delivered[0]?.request.html).not.toContain(
      'Renamed Church',
    );
    const [firstKey, secondKey] = emailSender.attemptedKeys;
    expect(secondKey).toBe(firstKey);
  });
});

describe('Church identity snapshot at queue time (ticket #1030, integration)', () => {
  const LOGO_KEY = 'public/churches/a/logo/first.png';
  const LOGO_URL = `https://storage.test/church/${LOGO_KEY}`;
  const ACCENT = '#2255aa';

  async function setIdentity({
    logoKey,
    accentColor,
  }: {
    logoKey: string | null;
    accentColor: string | null;
  }): Promise<void> {
    await testDb
      .update(church)
      .set({ logoKey, accentColor })
      .where(eq(church.id, fixture.churchA.id));
  }

  it('freezes the logo URL and accent into a chained invitation, whatever the Church changes before the send', async () => {
    await setIdentity({ logoKey: LOGO_KEY, accentColor: ACCENT });
    await mintInvitation();
    const [queued] = await testDb.select().from(outboxMessage);
    expect(queued?.payload).toMatchObject({
      churchLogoUrl: LOGO_URL,
      churchAccent: ACCENT,
    });

    await setIdentity({
      logoKey: 'public/churches/a/logo/second.png',
      accentColor: '#ff0000',
    });
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(emailSender.sent[0]).toMatchObject({
      kind: 'invitation.chained',
      churchLogoUrl: LOGO_URL,
      churchAccent: ACCENT,
    });
  });

  it('snapshots nulls for a Church without a logo or accent', async () => {
    await mintInvitation();
    const [queued] = await testDb.select().from(outboxMessage);
    expect(queued?.payload).toMatchObject({
      churchLogoUrl: null,
      churchAccent: null,
    });

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });
    expect(emailSender.sent[0]).toMatchObject({
      churchLogoUrl: null,
      churchAccent: null,
    });
  });

  it('freezes the identity into a Church bootstrap offer', async () => {
    await setIdentity({ logoKey: LOGO_KEY, accentColor: ACCENT });
    await manager.mintAdmin({
      churchId: ChurchId.from(fixture.churchA.id),
      inviterId: UserId.from(fixture.adminA),
      email: 'new-admin@fixture.test',
    });
    await setIdentity({ logoKey: null, accentColor: null });

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(emailSender.sent[0]).toMatchObject({
      kind: 'invitation.church-bootstrap',
      churchLogoUrl: LOGO_URL,
      churchAccent: ACCENT,
    });
  });

  it('freezes the identity into a Ministry invitation to an existing Member', async () => {
    await setIdentity({ logoKey: LOGO_KEY, accentColor: ACCENT });
    await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    await setIdentity({ logoKey: null, accentColor: null });

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(emailSender.sent[0]).toMatchObject({
      kind: 'invitation.ministry',
      churchLogoUrl: LOGO_URL,
      churchAccent: ACCENT,
    });
  });

  it('freezes the identity into a Notification when it is queued, whatever the Church changes before the send', async () => {
    await setIdentity({ logoKey: LOGO_KEY, accentColor: ACCENT });
    const shift = {
      eventTitle: 'Vigil',
      roleName: 'Guitar',
      sectorName: 'Band',
      startsAt: parseInstant({ value: '2026-12-24T22:00:00.000Z' }),
      endsAt: parseInstant({ value: '2026-12-24T23:00:00.000Z' }),
    };
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_cancelled',
        to: [
          {
            userId: UserId.from(fixture.adminA),
            churchId: ChurchId.from(fixture.churchA.id),
          },
        ],
        data: {
          churchName: 'Church A',
          cycleId: crypto.randomUUID(),
          eventId: crypto.randomUUID(),
          eventTitle: 'Vigil',
          start: shift.startsAt,
          churchTimezone: 'UTC',
          shifts: [shift],
        },
      }),
    );
    await setIdentity({ logoKey: null, accentColor: null });

    const [queued] = await testDb.select().from(outboxMessage);
    expect(queued?.payload).toMatchObject({
      kind: 'event_cancelled',
      data: { churchLogoUrl: LOGO_URL, churchAccent: ACCENT },
    });
    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    await buildDrainer({ emailSender }).drainOnce({ limit: 10 });
    expect(emailSender.sent[0]).toMatchObject({
      kind: 'event.cancelled',
      churchLogoUrl: LOGO_URL,
      churchAccent: ACCENT,
    });
  });

  it('still sends a Notification stored before the identity fields existed, name-only', async () => {
    const shift = {
      eventTitle: 'Vigil',
      roleName: 'Guitar',
      sectorName: 'Band',
      startsAt: parseInstant({ value: '2026-12-24T22:00:00.000Z' }),
      endsAt: parseInstant({ value: '2026-12-24T23:00:00.000Z' }),
    };
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'event_cancelled',
        to: [
          {
            userId: UserId.from(fixture.adminA),
            churchId: ChurchId.from(fixture.churchA.id),
          },
        ],
        data: {
          churchName: 'Church A',
          cycleId: crypto.randomUUID(),
          eventId: crypto.randomUUID(),
          eventTitle: 'Vigil',
          start: shift.startsAt,
          churchTimezone: 'UTC',
          shifts: [shift],
        },
      }),
    );
    // Rewrite the row into the shape stored before the identity fields.
    const [queued] = await testDb.select().from(outboxMessage);
    const { churchLogoUrl, churchAccent, ...oldData } = (
      queued?.payload as { data: Record<string, unknown> }
    ).data;
    await testDb
      .update(outboxMessage)
      .set({ payload: { ...(queued?.payload as object), data: oldData } })
      .where(eq(outboxMessage.id, queued?.id ?? ''));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.sent[0]).toMatchObject({ kind: 'event.cancelled' });
    const sentIdentity = emailSender.sent[0] as {
      churchLogoUrl?: string | null;
      churchAccent?: string | null;
    };
    expect(sentIdentity.churchLogoUrl ?? null).toBeNull();
    expect(sentIdentity.churchAccent ?? null).toBeNull();
  });

  it('still sends a chained invitation stored before the identity fields existed, name-only', async () => {
    await mintInvitation();
    // Rewrite the row into the shape stored before the identity fields.
    const [queued] = await testDb.select().from(outboxMessage);
    const {
      churchLogoUrl: _logo,
      churchAccent: _accent,
      churchLocality: _locality,
      ...oldPayload
    } = queued?.payload as Record<string, unknown>;
    await testDb
      .update(outboxMessage)
      .set({ payload: oldPayload })
      .where(eq(outboxMessage.id, queued?.id ?? ''));

    const emailSender = new CaptureEmailSender({ appName: 'Church' });
    const result = await buildDrainer({ emailSender }).drainOnce({ limit: 10 });

    expect(result).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(emailSender.sent[0]).toMatchObject({ kind: 'invitation.chained' });
    const sentIdentity = emailSender.sent[0] as {
      churchLogoUrl?: string | null;
      churchAccent?: string | null;
    };
    expect(sentIdentity.churchLogoUrl ?? null).toBeNull();
    expect(sentIdentity.churchAccent ?? null).toBeNull();
  });

  it('reads the current logo and accent when it snapshots', async () => {
    await setIdentity({ logoKey: LOGO_KEY, accentColor: ACCENT });
    await expect(
      churchIdentity.snapshot({ churchId: ChurchId.from(fixture.churchA.id) }),
    ).resolves.toEqual({ churchLogoUrl: LOGO_URL, churchAccent: ACCENT });
  });
});

describe('Held Notifications and the undo window (ticket #1440, integration)', () => {
  const start = '2026-11-02T12:00:00.000Z' as Instant;
  const { lengthMs } = appConfig.undoWindow;
  const undoWindows = new UndoWindows({ outboxRepository, config: appConfig });

  beforeEach(() => {
    setTestClock({ instant: start });
  });

  afterEach(() => {
    resetClock();
  });

  const churchId = () => ChurchId.from(fixture.churchA.id);
  const member = () => UserId.from(fixture.memberNoVolunteerA);
  const admin = () => UserId.from(fixture.adminA);
  const inboxOf = (userId: UserId) =>
    testDb.select().from(notification).where(eq(notification.userId, userId));

  let ministryInvitationId: string;

  beforeEach(async () => {
    // A stored invitation only gives the held notices real data to name.
    const invitation = await storeMemberInvitation({
      db: testDb,
      churchIdentity,
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: admin(),
      email: `${fixture.memberNoVolunteerA}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    ministryInvitationId = invitation.id;
    // Only the rows each test queues itself.
    await testDb.delete(outboxMessage);
  });

  interface HoldInput {
    window: UndoWindow;
    to: UserId;
  }

  async function holdNotice({ window, to }: HoldInput): Promise<void> {
    await unitOfWork.run((tx) =>
      notifications.enqueue({
        tx,
        kind: 'ministry_invitation',
        to: [{ userId: to, churchId: churchId() }],
        data: { ministryInvitationId },
        hold: window,
      }),
    );
  }

  function at(milliseconds: number): void {
    setTestClock({
      instant: addMilliseconds({ instant: start, milliseconds }),
    });
  }

  const drain = () =>
    buildDrainer({
      emailSender: new CaptureEmailSender({ appName: 'Church' }),
    }).drainOnce({ limit: 10 });

  it('opens a window of the configured length from now', () => {
    expect(appConfig.undoWindow.lengthMs).toBe(10_000);
    expect(undoWindows.start().endsAt).toBe('2026-11-02T12:00:10.000Z');
  });

  it('gives each window its own key', () => {
    expect(undoWindows.start().undoKey).not.toBe(undoWindows.start().undoKey);
  });

  it('does not deliver held Notifications before the window ends, and delivers them after', async () => {
    await holdNotice({ window: undoWindows.start(), to: member() });

    expect(await drain()).toEqual({ claimed: 0, sent: 0, failed: 0 });
    at(lengthMs - 1);
    expect(await drain()).toEqual({ claimed: 0, sent: 0, failed: 0 });
    expect(await inboxOf(member())).toHaveLength(0);

    at(lengthMs);
    expect(await drain()).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(await inboxOf(member())).toHaveLength(1);
  });

  it("cancelling a window removes only that window's pending Notifications", async () => {
    const undone = undoWindows.start();
    const kept = undoWindows.start();
    await holdNotice({ window: undone, to: member() });
    await holdNotice({ window: kept, to: admin() });

    at(lengthMs - 1);
    await unitOfWork.run((tx) => undoWindows.cancel({ tx, window: undone }));

    at(lengthMs);
    expect(await drain()).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(await inboxOf(member())).toHaveLength(0);
    expect(await inboxOf(admin())).toHaveLength(1);
  });

  it('refuses to cancel once a held row left pending, rolling back the whole undo', async () => {
    const window = undoWindows.start();
    await holdNotice({ window, to: member() });
    // A drain claimed the row (a clock skew between servers, say).
    await testDb.update(outboxMessage).set({ status: 'processing' });

    await expect(
      unitOfWork.run(async (tx) => {
        await notifications.enqueue({
          tx,
          kind: 'ministry_invitation',
          to: [{ userId: admin(), churchId: churchId() }],
          data: { ministryInvitationId },
        });
        await undoWindows.cancel({ tx, window });
      }),
    ).rejects.toThrow(UndoWindowClosedError);

    const rows = await testDb.select().from(outboxMessage);
    expect(rows.map((row) => row.status)).toEqual(['processing']);
  });

  it('refuses to cancel once the window ended, rolling back the whole undo and still delivering', async () => {
    const window = undoWindows.start();
    await holdNotice({ window, to: member() });
    at(lengthMs);

    await expect(
      unitOfWork.run(async (tx) => {
        await notifications.enqueue({
          tx,
          kind: 'ministry_invitation',
          to: [{ userId: admin(), churchId: churchId() }],
          data: { ministryInvitationId },
        });
        await undoWindows.cancel({ tx, window });
      }),
    ).rejects.toThrow(UndoWindowClosedError);

    expect(await drain()).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(await inboxOf(member())).toHaveLength(1);
    expect(await inboxOf(admin())).toHaveLength(0);
  });

  it('refuses to cancel an ended window that held no Notifications', async () => {
    const window = undoWindows.start();
    at(lengthMs - 1);
    await unitOfWork.run((tx) => undoWindows.cancel({ tx, window }));

    at(lengthMs);
    await expect(
      unitOfWork.run((tx) => undoWindows.cancel({ tx, window })),
    ).rejects.toThrow(UndoWindowClosedError);
  });

  it('refuses a window whose stated end is later than its held rows', async () => {
    const window = undoWindows.start();
    await holdNotice({ window, to: member() });
    at(lengthMs);
    const stretched: UndoWindow = {
      ...window,
      endsAt: addMilliseconds({
        instant: window.endsAt,
        milliseconds: lengthMs,
      }),
    };

    await expect(
      unitOfWork.run((tx) => undoWindows.cancel({ tx, window: stretched })),
    ).rejects.toThrow(UndoWindowClosedError);
    expect(await drain()).toEqual({ claimed: 1, sent: 1, failed: 0 });
  });
});
