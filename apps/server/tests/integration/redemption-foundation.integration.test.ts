import { appConfig } from '@church/app-config';
import {
  invitationVerificationCode,
  ministryInvitation,
  ministryMembership,
  ministryMembershipRole,
  outboxMessage,
  volunteer,
} from '@church/db';
import { OutboxDrainer } from '@lunalabs/notifications';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { emailTemplates } from '@/main/di/email-templates';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { InvitationVerificationCodeManager } from '@/modules/core/application/invitation-verification-code-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { ChurchInvitationId } from '@/modules/core/domain/branded-ids/church-invitation-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { MinistryInvitation } from '@/modules/core/domain/entities/ministry-invitation';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleInvitationVerificationCodeRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleSecurityLogRepository } from '@/modules/core/infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { OtelTracing } from '@/shared/infrastructure/services/otel-tracing';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

const verificationCodeRepository =
  new DrizzleInvitationVerificationCodeRepository({
    db: testDb,
    config: appConfig,
  });
const redemptionRepository = new DrizzleRedemptionRepository({
  db: testDb,
  volunteerRepository: new DrizzleVolunteerRepository({ db: testDb }),
});
const securityLogRepository = new DrizzleSecurityLogRepository({
  db: testDb,
});
const unitOfWork = new DrizzleUnitOfWork({ db: testDb });
const {
  manager: invitationManager,
  churchRepository,
  ministryInvitationRepository,
  outboxRepository,
  buildKinds,
  buildNotifier,
} = createMinistryInvitationTestHarness({ db: testDb });

interface RedemptionHarness {
  verificationCodeManager: InvitationVerificationCodeManager;
  redemptionManager: DbRedemptionManager;
}

const unusedIdentityGateway: RedemptionIdentityGateway = {
  async createAccount() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async acceptChurchInvitation() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async rejectChurchInvitation() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async setActiveChurch() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async isEmailRegistered() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async verifyPassword() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
  async signIn() {
    throw new Error('Identity gateway is not used by checkpoint-three tests.');
  },
};

function createHarness(): RedemptionHarness {
  const verificationCodeManager = new InvitationVerificationCodeManager({
    churchIdentity: nullChurchIdentity,
    repository: verificationCodeRepository,
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    generateCode: () => '123456',
    verificationCodeSecret: 'test-secret',
    config: appConfig,
  });
  return {
    verificationCodeManager,
    redemptionManager: new DbRedemptionManager({
      churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
      churchRepository,
      identityGateway: unusedIdentityGateway,
      invitationRepository: ministryInvitationRepository,
      invitationVerificationCodeManager: verificationCodeManager,
      redemptionRepository,
      securityLogRepository,
      unitOfWork,
      verificationCodeRepository,
      failureLog: { record: () => {} },
      membershipChanges: buildDrizzleMembershipChanges({ db: testDb }),
    }),
  };
}

interface CreateOutboxDrainerInput {
  emailSender: CaptureEmailSender;
}

function createOutboxDrainer({
  emailSender,
}: CreateOutboxDrainerInput): OutboxDrainer {
  return new OutboxDrainer({
    outboxRepository,
    kinds: buildKinds({ emailSender }),
    emailTransport: emailSender,
    notifier: buildNotifier({ emailSender }),
    unitOfWork,
    policy: appConfig.outbox,
    errorReporter: { report: () => undefined },
    tracing: new OtelTracing(),
  });
}

let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
});

async function mintInvitation() {
  return invitationManager.mint({
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email: 'new-redemption-user@fixture.test',
    ministryAccessLevel: 'leader',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
}

interface PairedChurchInvitationIdInput {
  invitation: MinistryInvitation;
}

/** Verification codes key on the Church half of a paired invitation. */
function pairedChurchInvitationId({
  invitation,
}: PairedChurchInvitationIdInput): ChurchInvitationId {
  if (!invitation.churchInvitationId)
    throw new Error('Expected a paired invitation.');
  return ChurchInvitationId.from(invitation.churchInvitationId);
}

describe('verification code persistence', () => {
  it('allows only one concurrent correct submission to consume a code', async () => {
    const invitation = await mintInvitation();
    const { verificationCodeManager } = createHarness();
    const now = new Date('2026-01-01T00:00:00.000Z');
    await verificationCodeManager.issue({
      churchId: ChurchId.from(fixture.churchA.id),
      churchInvitationId: pairedChurchInvitationId({ invitation }),
      recipientEmail: 'new-redemption-user@fixture.test',
      churchName: fixture.churchA.name,
      now,
    });

    const outcomes = await Promise.allSettled([
      verificationCodeManager.verify({
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        code: '123456',
        now,
      }),
      verificationCodeManager.verify({
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        code: '123456',
        now,
      }),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      outcomes.filter((outcome) => outcome.status === 'rejected'),
    ).toHaveLength(1);
  });

  it('resumes only the redemption request that consumed the code', async () => {
    const invitation = await mintInvitation();
    const { verificationCodeManager } = createHarness();
    const now = new Date('2026-01-01T00:00:00.000Z');
    const idempotencyKey = '11111111-1111-4111-8111-111111111111';
    await verificationCodeManager.issue({
      churchId: ChurchId.from(fixture.churchA.id),
      churchInvitationId: pairedChurchInvitationId({ invitation }),
      recipientEmail: 'new-redemption-user@fixture.test',
      churchName: fixture.churchA.name,
      now,
    });

    await verificationCodeManager.verify({
      churchInvitationId: pairedChurchInvitationId({ invitation }),
      code: '123456',
      idempotencyKey,
      now,
    });
    await expect(
      verificationCodeManager.verify({
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        code: '123456',
        idempotencyKey,
        now,
      }),
    ).resolves.toBeUndefined();
    await expect(
      verificationCodeManager.verify({
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        code: '123456',
        idempotencyKey: '22222222-2222-4222-8222-222222222222',
        now,
      }),
    ).rejects.toMatchObject({ code: 'VERIFICATION_CODE_CONSUMED' });
  });

  it('reads a stored redemption outcome back through its schema, refusing a malformed one', async () => {
    const invitation = await mintInvitation();
    const { verificationCodeManager } = createHarness();
    const churchInvitationId = pairedChurchInvitationId({ invitation });
    const now = new Date('2026-01-01T00:00:00.000Z');
    const idempotencyKey = '33333333-3333-4333-8333-333333333333';
    await verificationCodeManager.issue({
      churchId: ChurchId.from(fixture.churchA.id),
      churchInvitationId,
      recipientEmail: 'new-redemption-user@fixture.test',
      churchName: fixture.churchA.name,
      now,
    });
    await verificationCodeManager.verify({
      churchInvitationId,
      code: '123456',
      idempotencyKey,
      now,
    });
    const stored = {
      email: 'new-redemption-user@fixture.test',
      outcome: {
        kind: 'full-success' as const,
        volunteerId: VolunteerId.from('44444444-4444-4444-8444-444444444444'),
      },
    };
    const key = {
      churchInvitationId,
      redemptionIdempotencyKey: idempotencyKey,
    };
    await unitOfWork.run((tx) =>
      verificationCodeRepository.recordRedemptionOutcome({
        ...key,
        outcome: stored,
        tx,
      }),
    );

    await expect(
      verificationCodeRepository.findRedemptionOutcome(key),
    ).resolves.toEqual(stored);
    await expect(
      verificationCodeRepository.findRedemptionOutcome({
        churchInvitationId,
        redemptionIdempotencyKey: '55555555-5555-4555-8555-555555555555',
      }),
    ).resolves.toBeNull();

    await testDb
      .update(invitationVerificationCode)
      .set({
        redemptionOutcome: { email: stored.email, outcome: { kind: 'x' } },
      })
      .where(
        eq(invitationVerificationCode.churchInvitationId, churchInvitationId),
      );
    await expect(
      verificationCodeRepository.findRedemptionOutcome(key),
    ).rejects.toThrow();
  });

  it('never increments past five failed attempts under concurrent invalid submissions', async () => {
    const invitation = await mintInvitation();
    const { verificationCodeManager } = createHarness();
    const now = new Date('2026-01-01T00:00:00.000Z');
    await verificationCodeManager.issue({
      churchId: ChurchId.from(fixture.churchA.id),
      churchInvitationId: pairedChurchInvitationId({ invitation }),
      recipientEmail: 'new-redemption-user@fixture.test',
      churchName: fixture.churchA.name,
      now,
    });

    const outcomes = await Promise.allSettled(
      Array.from({ length: 12 }, () =>
        verificationCodeManager.verify({
          churchInvitationId: pairedChurchInvitationId({ invitation }),
          code: '000000',
          now,
        }),
      ),
    );
    const [stored] = await testDb
      .select({ failedAttempts: invitationVerificationCode.failedAttempts })
      .from(invitationVerificationCode)
      .where(
        eq(
          invitationVerificationCode.churchInvitationId,
          pairedChurchInvitationId({ invitation }),
        ),
      );

    expect(outcomes).toHaveLength(12);
    expect(stored?.failedAttempts).toBe(5);
  });

  it('allows only one concurrent resend claim and dispatch', async () => {
    const invitation = await mintInvitation();
    const emailSenderA = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const emailSenderB = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const now = new Date('2026-01-01T00:00:00.000Z');
    const managerA = new InvitationVerificationCodeManager({
      churchIdentity: nullChurchIdentity,
      repository: verificationCodeRepository,
      emailSender: emailSenderA,
      generateCode: () => '123456',
      verificationCodeSecret: 'test-secret',
      config: appConfig,
    });
    const managerB = new InvitationVerificationCodeManager({
      churchIdentity: nullChurchIdentity,
      repository: verificationCodeRepository,
      emailSender: emailSenderB,
      generateCode: () => '123456',
      verificationCodeSecret: 'test-secret',
      config: appConfig,
    });

    const outcomes = await Promise.allSettled([
      managerA.issue({
        churchId: ChurchId.from(fixture.churchA.id),
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        recipientEmail: 'new-redemption-user@fixture.test',
        churchName: fixture.churchA.name,
        now,
      }),
      managerB.issue({
        churchId: ChurchId.from(fixture.churchA.id),
        churchInvitationId: pairedChurchInvitationId({ invitation }),
        recipientEmail: 'new-redemption-user@fixture.test',
        churchName: fixture.churchA.name,
        now,
      }),
    ]);

    expect(
      outcomes.filter((outcome) => outcome.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(emailSenderA.sent.length + emailSenderB.sent.length).toBe(1);
  });
});

describe('checkpoint-three redemption persistence', () => {
  it('derives Ministry access and roles from the pending invitation in one transaction', async () => {
    const invitation = await mintInvitation();
    await createOutboxDrainer({
      emailSender: new CaptureEmailSender({
        appName: 'Church',
        templates: emailTemplates,
      }),
    }).drainOnce({ limit: 10 });
    const { redemptionManager } = createHarness();

    const correlationId = '11111111-1111-4111-8111-111111111111';
    const volunteerId = await redemptionManager.acceptPendingMinistryInvitation(
      {
        churchId: ChurchId.from(fixture.churchA.id),
        ministryInvitationId: invitation.id,
        userId: UserId.from(fixture.memberNoVolunteerA),
        acceptedAt: new Date('2026-01-01T00:00:00.000Z'),
        correlationId,
      },
    );
    const [membership] = await testDb
      .select({
        id: ministryMembership.id,
        ministryId: ministryMembership.ministryId,
        ministryAccessLevel: storedMinistryLevel,
      })
      .from(ministryMembership)
      .where(eq(ministryMembership.volunteerId, volunteerId));
    const grantedRoles = await testDb
      .select({ roleId: ministryMembershipRole.roleId })
      .from(ministryMembershipRole)
      .where(
        eq(ministryMembershipRole.ministryMembershipId, membership?.id ?? ''),
      );

    expect(membership?.ministryId).toBe(fixture.ministryOneA);
    expect(membership?.ministryAccessLevel).toBe('leader');
    expect(grantedRoles).toEqual([{ roleId: fixture.roleInMinistryOneA }]);
    expect(
      await testDb
        .select()
        .from(outboxMessage)
        .where(eq(outboxMessage.correlationId, correlationId)),
    ).toEqual([]);
  });

  it('rejects expired and cross-Church acceptance without partial grants', async () => {
    const invitation = await mintInvitation();
    const { redemptionManager } = createHarness();
    const expiredAt = new Date('2026-01-01T00:00:00.000Z');
    await testDb
      .update(ministryInvitation)
      .set({ expiresAt: new Date(expiredAt.getTime() - 1) })
      .where(eq(ministryInvitation.id, invitation.id));

    await expect(
      redemptionManager.acceptPendingMinistryInvitation({
        churchId: ChurchId.from(fixture.churchB.id),
        ministryInvitationId: invitation.id,
        userId: UserId.from(fixture.memberNoVolunteerA),
        acceptedAt: expiredAt,
      }),
    ).rejects.toThrow('Pending ministry invitation not found');

    await expect(
      redemptionManager.acceptPendingMinistryInvitation({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryInvitationId: invitation.id,
        userId: UserId.from(fixture.memberNoVolunteerA),
        acceptedAt: expiredAt,
      }),
    ).rejects.toThrow('Pending ministry invitation not found');

    const grants = await testDb
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.churchId, fixture.churchA.id),
          eq(volunteer.userId, fixture.memberNoVolunteerA),
        ),
      );
    expect(grants).toHaveLength(0);
  });

  it('rolls back every grant when checkpoint three cannot create the Volunteer', async () => {
    const invitation = await mintInvitation();
    const { redemptionManager } = createHarness();
    const existingMemberships = await testDb
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.churchId, fixture.churchA.id),
          eq(ministryMembership.ministryId, fixture.ministryOneA),
        ),
      );

    // No `user` row exists for this id, so the Volunteer insert's FK to
    // `user.id` fails — the acceptance path only reuses an *existing* active
    // Volunteer profile for a real, already-volunteering User (idempotency,
    // covered above); it never fabricates one.
    await expect(
      redemptionManager.acceptPendingMinistryInvitation({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryInvitationId: invitation.id,
        userId: UserId.from('99999999-9999-4999-8999-999999999999'),
        acceptedAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ).rejects.toThrow();

    const [storedInvitation] = await testDb
      .select({ status: ministryInvitation.status })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, invitation.id));
    const acceptedMemberships = await testDb
      .select({ id: ministryMembership.id })
      .from(ministryMembership)
      .where(
        and(
          eq(ministryMembership.churchId, fixture.churchA.id),
          eq(ministryMembership.ministryId, fixture.ministryOneA),
        ),
      );
    expect(storedInvitation?.status).toBe('pending');
    expect(acceptedMemberships).toEqual(existingMemberships);
  });
});
