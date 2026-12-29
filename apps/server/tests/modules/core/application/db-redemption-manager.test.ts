import { describe, expect, it, vi } from 'vitest';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { ChurchInvitationId } from '@/modules/core/domain/branded-ids/church-invitation-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IInvitationVerificationCodeManager } from '@/modules/core/domain/contracts/application/invitation-verification-code-manager';
import type {
  AcceptPendingMinistryInvitationInput,
  PublicRedemptionPreview,
} from '@/modules/core/domain/contracts/application/redemption-manager';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { InvitationVerificationCodeRepository } from '@/modules/core/domain/contracts/infrastructure/invitation-verification-code.repository';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type { RedemptionRepository } from '@/modules/core/domain/contracts/infrastructure/redemption.repository';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '@/modules/core/domain/contracts/infrastructure/security-log.repository';
import type { Church } from '@/modules/core/domain/entities/church';
import type { RedemptionBundle } from '@/modules/core/domain/entities/redemption-bundle';
import { CrossChurchVolunteerConflictError } from '@/modules/core/domain/errors/cross-church-volunteer-conflict';
import { VerificationCodeError } from '@/modules/core/domain/errors/verification-code-error';
import { reviewTokenFor } from '@/modules/core/domain/services/invitations/redemption-review-token';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

const CHURCH_ID = ChurchId.from('11111111-1111-4111-8111-111111111111');
const MINISTRY_INVITATION_ID = MinistryInvitationId.from(
  '22222222-2222-4222-8222-222222222222',
);
const CHURCH_INVITATION_ID = ChurchInvitationId.from(
  '66666666-6666-4666-8666-666666666666',
);
const USER_ID = UserId.from('33333333-3333-4333-8333-333333333333');
const VOLUNTEER_ID = VolunteerId.from('44444444-4444-4444-8444-444444444444');
const SOURCE_CHURCH_ID = ChurchId.from('77777777-7777-4777-8777-777777777777');
const IDEMPOTENCY_KEY = '55555555-5555-4555-8555-555555555555';
const CHURCH_EXPIRES_AT = new Date('2026-08-03T12:00:00.000Z');
const BEFORE_EXPIRY = new Date('2026-08-01T12:00:00.000Z');
const CHURCH_ONLY_BUNDLE: RedemptionBundle = {
  churchAccessLevel: 'member',
  churchExpiresAt: CHURCH_EXPIRES_AT,
  ministries: [],
};

interface RedemptionManagerHarness {
  acceptedInputs: AcceptPendingMinistryInvitationInput[];
  churchRepository: ChurchRepository;
  identityGateway: RedemptionIdentityGateway;
  invitationRepository: Pick<
    MinistryInvitationRepository,
    | 'findPublicRedemptionPreview'
    | 'lockChurchInvitation'
    | 'findChurchInvitationContext'
    | 'isChurchInvitationAddressedToUser'
    | 'findRedemptionBundle'
  >;
  manager: DbRedemptionManager;
  /** The Church lock and the first locks after it, to check their order. */
  locks: {
    lockChurch: ReturnType<typeof vi.fn>;
    lockInvitedMinistries: ReturnType<typeof vi.fn>;
  };
  verificationCodeRepository: InvitationVerificationCodeRepository;
  recordChurchOnlyPartialAcceptance: ReturnType<typeof vi.fn>;
  verificationCodeManager: IInvitationVerificationCodeManager;
}

interface CreateHarnessInput {
  accept?: () => Promise<void>;
  /** Whether the person already is a Church Member; true by default. */
  isMember?: boolean;
  persist?: () => Promise<void>;
  previews?: (PublicRedemptionPreview | null)[];
  setActive?: () => Promise<void>;
  verify?: () => Promise<void>;
}

function createHarness({
  accept = async () => {},
  isMember = true,
  persist = async () => {},
  previews,
  setActive = async () => {},
  verify = async () => {},
}: CreateHarnessInput = {}): RedemptionManagerHarness {
  const preview: PublicRedemptionPreview = {
    churchId: CHURCH_ID,
    churchInvitationId: CHURCH_INVITATION_ID,
    email: 'invitee@example.test',
    churchName: 'St. Peter',
    churchAccessLevel: 'member',
    expiresAt: new Date('2026-08-03T12:00:00.000Z'),
    inviterName: 'Maria Souza',
    ministries: [
      {
        ministryInvitationId: MINISTRY_INVITATION_ID,
        ministryName: 'Worship',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Singer'],
      },
    ],
  };
  let previewIndex = 0;
  const invitationRepository = {
    findPublicRedemptionPreview: vi.fn().mockImplementation(() => {
      const results = previews ?? [preview];
      const result = results[Math.min(previewIndex, results.length - 1)];
      previewIndex += 1;
      return Promise.resolve(result ?? null);
    }),
    lockChurchInvitation: vi
      .fn()
      .mockResolvedValue({ status: 'pending', resendCount: 0 }),
    findChurchInvitationContext: vi.fn().mockResolvedValue({
      churchId: CHURCH_ID,
      churchName: 'St. Peter',
      email: 'invitee@example.test',
      status: 'pending',
      churchAccessLevel: 'member',
      expiresAt: CHURCH_EXPIRES_AT,
      inviterName: 'Pastor Paulo',
    }),
    isChurchInvitationAddressedToUser: vi.fn().mockResolvedValue(true),
    findRedemptionBundle: vi.fn().mockResolvedValue(CHURCH_ONLY_BUNDLE),
  } as RedemptionManagerHarness['invitationRepository'];
  const verificationCodeManager: IInvitationVerificationCodeManager = {
    issue: vi.fn(),
    verify: vi.fn().mockImplementation(verify),
  };
  const identityGateway: RedemptionIdentityGateway = {
    createAccount: vi.fn().mockResolvedValue({
      userId: USER_ID,
      sessionCookie:
        'better-auth.session_token=session-token; Path=/; HttpOnly',
    }),
    acceptChurchInvitation: vi.fn().mockImplementation(accept),
    rejectChurchInvitation: vi.fn(),
    setActiveChurch: vi.fn().mockImplementation(setActive),
    isEmailRegistered: vi.fn().mockResolvedValue(false),
    verifyPassword: vi.fn().mockResolvedValue(true),
    signIn: vi.fn().mockResolvedValue('better-auth.session_token=fresh'),
  };
  const verificationCodeRepository = {
    recordRedemptionOutcome: vi.fn().mockResolvedValue(undefined),
    findRedemptionOutcome: vi.fn().mockResolvedValue(null),
  } as unknown as InvitationVerificationCodeRepository;
  const acceptedInputs: AcceptPendingMinistryInvitationInput[] = [];
  const recordChurchOnlyPartialAcceptance = vi
    .fn()
    .mockResolvedValue(undefined);
  const locks = {
    lockChurch: vi.fn().mockResolvedValue(undefined),
    lockInvitedMinistries: vi.fn().mockResolvedValue([]),
  };
  const redemptionRepository: RedemptionRepository = {
    lockInvitedMinistries: locks.lockInvitedMinistries,
    isChurchMember: async () => isMember,
    async acceptPendingMinistryInvitation(input) {
      await persist();
      acceptedInputs.push(input);
      return {
        volunteerId: VOLUNTEER_ID,
        ministryId: MinistryId.from('66666666-6666-4666-8666-666666666666'),
        ministryMembershipId: '88888888-8888-4888-8888-888888888888',
      };
    },
    async declineMinistryInvitation() {},
    async declineChurchInvitation() {
      return 'declined' as const;
    },
    recordChurchInvitationAcceptance: async () => {},
    recordChurchOnlyPartialAcceptance,
  };
  const unitOfWork: UnitOfWork = {
    async run(fn) {
      const transaction = {} as TransactionContext;
      return fn(transaction);
    },
    async runWith({ work }) {
      return this.run(work);
    },
  };
  const securityLogRepository: SecurityLogRepository = {
    recordIdentityMismatch: vi.fn(),
  };
  const churchRepository: ChurchRepository = {
    getById: vi
      .fn()
      .mockResolvedValue({ name: 'Riverside Fellowship' } as Church),
    getBySlug: vi.fn(),
    listAdminUserIds: vi.fn(),
    listTimeZones: vi.fn(),
    findMemberEmail: vi.fn(),
    findMemberContact: vi.fn(),
    findUserName: vi.fn(),
    getSettings: vi.fn(),
    saveSettings: vi.fn(),
    slugAvailability: vi.fn(),
    saveLogoKey: vi.fn(),
    findPublicIdentityBySlug: vi.fn(),
    findPublicAddresses: vi.fn(),
    getPublicContactDetails: vi.fn(),
    getAddressUsage: vi.fn(),
    legalDocumentHeldElsewhere: vi.fn(),
  };
  return {
    acceptedInputs,
    churchRepository,
    identityGateway,
    invitationRepository,
    verificationCodeRepository,
    manager: new DbRedemptionManager({
      churchAccessRepository: { lockChurch: locks.lockChurch },
      churchRepository,
      identityGateway,
      invitationRepository:
        invitationRepository as MinistryInvitationRepository,
      invitationVerificationCodeManager: verificationCodeManager,
      redemptionRepository,
      securityLogRepository,
      unitOfWork,
      verificationCodeRepository,
      failureLog: { record: vi.fn() },
      membershipChanges: [
        {
          module: 'scheduling',
          lock: vi.fn().mockResolvedValue(undefined),
          guard: vi.fn().mockResolvedValue(undefined),
          apply: vi.fn().mockResolvedValue({ audit: {}, notice: {} }),
          undo: vi.fn().mockResolvedValue({}),
          previewTransferredEnd: vi.fn().mockResolvedValue([]),
        },
      ],
    }),
    recordChurchOnlyPartialAcceptance,
    verificationCodeManager,
    locks,
  };
}

/** Whether the Church lock came before every other lock the acceptance took. */
function churchLockedFirst({
  locks,
  invitationRepository,
}: Pick<RedemptionManagerHarness, 'locks' | 'invitationRepository'>) {
  const [church = Number.POSITIVE_INFINITY] =
    locks.lockChurch.mock.invocationCallOrder;
  const others = [
    ...locks.lockInvitedMinistries.mock.invocationCallOrder,
    ...vi.mocked(invitationRepository.lockChurchInvitation).mock
      .invocationCallOrder,
  ];
  return others.length > 0 && others.every((order) => church < order);
}

describe('DbRedemptionManager', () => {
  it('sends a verification code only after confirming a public invitation preview', async () => {
    const { manager, verificationCodeManager } = createHarness();

    const sent = await manager.requestVerificationCode({
      churchInvitationId: CHURCH_INVITATION_ID,
    });

    expect(sent).toBe(true);
    expect(verificationCodeManager.issue).toHaveBeenCalledWith({
      churchId: CHURCH_ID,
      churchInvitationId: CHURCH_INVITATION_ID,
      recipientEmail: 'invitee@example.test',
      churchName: 'St. Peter',
      now: expect.any(Date),
    });
  });

  it('sends no code for an unavailable Church Invitation', async () => {
    const { manager, verificationCodeManager } = createHarness({
      previews: [null],
    });

    await expect(
      manager.requestVerificationCode({
        churchInvitationId: CHURCH_INVITATION_ID,
      }),
    ).resolves.toBe(false);

    expect(verificationCodeManager.issue).not.toHaveBeenCalled();
  });

  it('does not create an account when code verification fails', async () => {
    const verificationError = new VerificationCodeError({
      code: 'VERIFICATION_CODE_INVALID',
    });
    const { identityGateway, manager } = createHarness({
      verify: async () => {
        throw verificationError;
      },
    });

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '000000',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });
    expect(identityGateway.createAccount).not.toHaveBeenCalled();
  });

  it('forwards the authenticated session and correlation id after all checkpoints succeed', async () => {
    const { acceptedInputs, identityGateway, manager } = createHarness();

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'full-success',
      volunteerId: VOLUNTEER_ID,
      sessionCookie:
        'better-auth.session_token=session-token; Path=/; HttpOnly',
    });
    const acceptInvitationMock = vi.mocked(
      identityGateway.acceptChurchInvitation,
    );
    const setActiveChurchMock = vi.mocked(identityGateway.setActiveChurch);
    expect(acceptInvitationMock.mock.invocationCallOrder[0]).toBeLessThan(
      setActiveChurchMock.mock.invocationCallOrder[0] ??
        Number.POSITIVE_INFINITY,
    );
    expect(acceptedInputs).toEqual([
      expect.objectContaining({ correlationId: IDEMPOTENCY_KEY }),
    ]);
  });

  it('replays the committed outcome with a fresh session to a same-key retry', async () => {
    const { identityGateway, manager, verificationCodeRepository } =
      createHarness({ previews: [null] });
    vi.mocked(
      verificationCodeRepository.findRedemptionOutcome,
    ).mockResolvedValue({
      email: 'invitee@example.test',
      outcome: { kind: 'full-success', volunteerId: VOLUNTEER_ID },
    });

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'full-success',
      volunteerId: VOLUNTEER_ID,
      sessionCookie: 'better-auth.session_token=fresh',
    });
    expect(identityGateway.createAccount).not.toHaveBeenCalled();
  });

  it('gives a concurrent same-key loser the winner outcome instead of failing', async () => {
    const { manager, verificationCodeRepository, invitationRepository } =
      createHarness();
    vi.mocked(invitationRepository.lockChurchInvitation).mockResolvedValue({
      status: 'accepted',
      resendCount: 0,
    } as never);
    vi.mocked(
      verificationCodeRepository.findRedemptionOutcome,
    ).mockResolvedValue({
      email: 'invitee@example.test',
      outcome: { kind: 'full-success', volunteerId: null },
    });

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toMatchObject({ kind: 'full-success', volunteerId: null });
  });

  it('refuses the replay when the password does not open the account', async () => {
    const { identityGateway, manager, verificationCodeRepository } =
      createHarness({ previews: [null] });
    vi.mocked(
      verificationCodeRepository.findRedemptionOutcome,
    ).mockResolvedValue({
      email: 'invitee@example.test',
      outcome: { kind: 'full-success', volunteerId: null },
    });
    vi.mocked(identityGateway.signIn).mockResolvedValue(null);

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'wrong-password-123',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });
  });

  it('reports a retryable Ministry failure when the grant step throws', async () => {
    const { manager } = createHarness({
      persist: async () => {
        throw new Error('database unavailable');
      },
    });

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'retryable-failure',
      reason: 'MINISTRY_ACCEPTANCE_FAILED',
    });
  });

  it('returns the cross-Church split naming both Churches when an active profile blocks the Ministry half', async () => {
    const { manager, recordChurchOnlyPartialAcceptance, churchRepository } =
      createHarness({
        persist: async () => {
          throw new CrossChurchVolunteerConflictError({
            sourceChurchId: SOURCE_CHURCH_ID,
          });
        },
      });

    const outcome = await manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(outcome).toEqual({
      kind: 'church-only',
      sourceChurchName: 'Riverside Fellowship',
      destinationChurchId: CHURCH_ID,
      destinationChurchName: 'St. Peter',
      ministryInvitationId: MINISTRY_INVITATION_ID,
      ministryName: 'Worship',
      sessionCookie:
        'better-auth.session_token=session-token; Path=/; HttpOnly',
    });
    expect(churchRepository.getById).toHaveBeenCalledWith({
      id: SOURCE_CHURCH_ID,
    });
    expect(recordChurchOnlyPartialAcceptance).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: CHURCH_ID,
        ministryInvitationId: MINISTRY_INVITATION_ID,
        userId: USER_ID,
        correlationId: IDEMPOTENCY_KEY,
      }),
    );
  });
});

describe('the Church lock, first in every acceptance (spec #1545 section 5)', () => {
  it('a new person: before the Ministries and the Church Invitation', async () => {
    const harness = createHarness();

    await harness.manager.redeemNewUser({
      churchInvitationId: CHURCH_INVITATION_ID,
      name: 'New Volunteer',
      password: 'correct-horse-battery-staple',
      code: '123456',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(harness.locks.lockChurch).toHaveBeenCalledWith({
      churchId: CHURCH_ID,
      tx: expect.anything(),
    });
    expect(churchLockedFirst(harness)).toBe(true);
  });

  it('a signed-in person: before the Church Invitation', async () => {
    const harness = createHarness();

    await harness.manager.acceptChurchInvitation({
      churchInvitationId: CHURCH_INVITATION_ID,
      userId: USER_ID,
      sessionCookie: 'better-auth.session_token=session-token',
      idempotencyKey: IDEMPOTENCY_KEY,
      reviewToken: reviewTokenFor({ bundle: CHURCH_ONLY_BUNDLE }),
      now: BEFORE_EXPIRY,
    });

    expect(harness.locks.lockChurch).toHaveBeenCalledWith({
      churchId: CHURCH_ID,
      tx: expect.anything(),
    });
    expect(churchLockedFirst(harness)).toBe(true);
  });
});

describe('DbRedemptionManager signed-in Church-only acceptance', () => {
  function acceptReviewed(manager: DbRedemptionManager) {
    return manager.acceptChurchInvitation({
      churchInvitationId: CHURCH_INVITATION_ID,
      userId: USER_ID,
      sessionCookie: 'better-auth.session_token=session-token',
      idempotencyKey: IDEMPOTENCY_KEY,
      reviewToken: reviewTokenFor({ bundle: CHURCH_ONLY_BUNDLE }),
      now: BEFORE_EXPIRY,
    });
  }

  it('answers IDENTITY_FAILED when the identity gateway refuses the Church Invitation', async () => {
    const { manager, identityGateway } = createHarness({
      accept: () => Promise.reject(new Error('Better Auth refused')),
      isMember: false,
    });

    expect(await acceptReviewed(manager)).toEqual({
      kind: 'terminal-failure',
      reason: 'IDENTITY_FAILED',
    });
    expect(identityGateway.setActiveChurch).not.toHaveBeenCalled();
  });

  it('answers IDENTITY_FAILED to a member the invitation is no longer addressed to under the lock', async () => {
    const { manager, invitationRepository, identityGateway } = createHarness();
    vi.mocked(invitationRepository.isChurchInvitationAddressedToUser)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);

    expect(await acceptReviewed(manager)).toEqual({
      kind: 'terminal-failure',
      reason: 'IDENTITY_FAILED',
    });
    expect(identityGateway.setActiveChurch).not.toHaveBeenCalled();
  });

  it('answers INVITATION_UNAVAILABLE when the invitation expires between the review and the lock', async () => {
    const { manager, invitationRepository, identityGateway } = createHarness();
    vi.mocked(invitationRepository.findRedemptionBundle).mockResolvedValue({
      ...CHURCH_ONLY_BUNDLE,
      churchExpiresAt: BEFORE_EXPIRY,
    });

    expect(await acceptReviewed(manager)).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(identityGateway.acceptChurchInvitation).not.toHaveBeenCalled();
  });

  it('answers retryable-failure when the identity gateway fails to set the Active Church', async () => {
    const { manager } = createHarness({
      setActive: () => Promise.reject(new Error('session write failed')),
    });

    expect(await acceptReviewed(manager)).toEqual({
      kind: 'retryable-failure',
      reason: 'IDENTITY_FAILED',
    });
  });
});
