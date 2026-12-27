import { appConfig } from '@church/app-config';
import {
  accessGrant,
  account,
  invitation as churchInvitation,
  member,
  ministry,
  ministryInvitation,
  ministryMembership,
  ministryMembershipRole,
  outboxMessage,
  role,
  session,
  user,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { and, asc, eq } from 'drizzle-orm';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import { auth, createServerAuth } from '@/main/di/server-auth';
import { createFastify } from '@/main/fastify/setup';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { DbVolunteerTransferManager } from '@/modules/core/application/db-volunteer-transfer-manager';
import { revokeMinistryHalf } from '@/modules/core/application/invitation-revocation';
import { InvitationVerificationCodeManager } from '@/modules/core/application/invitation-verification-code-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type {
  AcceptedMinistryGrant,
  AcceptMinistryInvitationInput,
  DeclineChurchInvitationInput,
  DeclineChurchInvitationResult,
  DeclineMinistryInvitationInput,
  IsChurchMemberInput,
  LockInvitedMinistriesInput,
  RecordChurchInvitationAcceptanceInput,
  RecordChurchOnlyPartialAcceptanceInput,
  RedemptionRepository,
} from '@/modules/core/domain/contracts/infrastructure/redemption.repository';
import type {
  RedemptionFailureEntry,
  RedemptionFailureLog,
} from '@/modules/core/domain/contracts/infrastructure/redemption-failure-log';
import type {
  AcceptChurchInvitationInput,
  CreateRedemptionAccountInput,
  CreateRedemptionAccountOutput,
  SetActiveRedemptionChurchInput,
} from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleInvitationVerificationCodeRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleSecurityLogRepository } from '@/modules/core/infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { BetterAuthRedemptionIdentityGateway } from '@/modules/core/infrastructure/services/better-auth-redemption-identity-gateway';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { runOperatorCommand } from '@/scripts/operator';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildChurchInvitation } from '@/seeds/builders/invitation';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  buildAvailabilityCheckManager,
  seedAskableSchedule,
} from '@/tests/test-support/asking-schedule';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import { RedemptionControllers } from '@/tests/test-support/redemption-controllers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

type IdentityFault =
  | 'after-account'
  | 'after-church-admission'
  | 'after-church-grant';

/** The real Better Auth gateway, with failures injected after its writes. */
class FaultInjectingIdentityGateway extends BetterAuthRedemptionIdentityGateway {
  failNext: IdentityFault | undefined;
  /** Runs before sign-up: lets a test commit a racing User first. */
  beforeAccount: (() => Promise<void>) | undefined;
  /** Runs once the Church half is recorded and granted, before the commit. */
  afterGrant: (() => Promise<void>) | undefined;

  constructor() {
    super({ auth, createTransactionAuth: createServerAuth });
  }

  async createAccount(
    input: CreateRedemptionAccountInput,
  ): Promise<CreateRedemptionAccountOutput> {
    await this.beforeAccount?.();
    const account = await super.createAccount(input);
    this.trip({ fault: 'after-account' });
    return account;
  }

  async acceptChurchInvitation(
    input: AcceptChurchInvitationInput,
  ): Promise<void> {
    await super.acceptChurchInvitation(input);
    this.trip({ fault: 'after-church-admission' });
  }

  /** The step after the acceptance is recorded, so the grant already exists. */
  async setActiveChurch(input: SetActiveRedemptionChurchInput): Promise<void> {
    this.trip({ fault: 'after-church-grant' });
    await this.afterGrant?.();
    await super.setActiveChurch(input);
  }

  private trip({ fault }: TripInput): void {
    if (this.failNext !== fault) return;
    this.failNext = undefined;
    throw new Error(`Injected identity failure ${fault}.`);
  }
}

interface TripInput {
  fault: IdentityFault;
}

class RecordingFailureLog implements RedemptionFailureLog {
  entries: RedemptionFailureEntry[] = [];

  record(entry: RedemptionFailureEntry): void {
    this.entries.push(entry);
  }
}

class FailOnceAfterCheckpointThreeRepository implements RedemptionRepository {
  failNextAcceptance = true;

  constructor({ delegate }: FailOnceAfterCheckpointThreeRepositoryInput) {
    this.delegate = delegate;
  }

  private readonly delegate: RedemptionRepository;

  async lockInvitedMinistries(
    input: LockInvitedMinistriesInput,
  ): Promise<MinistryId[]> {
    return this.delegate.lockInvitedMinistries(input);
  }

  async isChurchMember(input: IsChurchMemberInput): Promise<boolean> {
    return this.delegate.isChurchMember(input);
  }

  async acceptPendingMinistryInvitation(
    input: AcceptMinistryInvitationInput,
  ): Promise<AcceptedMinistryGrant> {
    const grant = await this.delegate.acceptPendingMinistryInvitation(input);
    if (this.failNextAcceptance) {
      this.failNextAcceptance = false;
      throw new Error('Forced checkpoint-three failure.');
    }
    return grant;
  }

  async declineMinistryInvitation(
    input: DeclineMinistryInvitationInput,
  ): Promise<void> {
    return this.delegate.declineMinistryInvitation(input);
  }

  async declineChurchInvitation(
    input: DeclineChurchInvitationInput,
  ): Promise<DeclineChurchInvitationResult> {
    return this.delegate.declineChurchInvitation(input);
  }

  async recordChurchInvitationAcceptance(
    input: RecordChurchInvitationAcceptanceInput,
  ): Promise<void> {
    return this.delegate.recordChurchInvitationAcceptance(input);
  }

  async recordChurchOnlyPartialAcceptance(
    input: RecordChurchOnlyPartialAcceptanceInput,
  ): Promise<void> {
    return this.delegate.recordChurchOnlyPartialAcceptance(input);
  }
}

interface RedemptionHttpHarness {
  app: FastifyTypedInstance;
  identityGateway: FaultInjectingIdentityGateway;
  failureLog: RecordingFailureLog;
}

interface FailOnceAfterCheckpointThreeRepositoryInput {
  delegate: RedemptionRepository;
}

interface CreateHarnessInput {
  redemptionRepository?: RedemptionRepository;
}

interface RedemptionUrlInput {
  invitationId: string;
}

/**
 * The public limits live in module state for the whole file; this suite tests
 * redemption, not throttling (redemption-public-decline covers 429), so it must
 * not trip them as tests accumulate.
 */
const relaxedLimit = {
  ...appConfig.redemptionRateLimit.perPerson,
  maxRequests: 1_000,
};
const suiteConfig = {
  ...appConfig,
  redemptionRateLimit: { perPerson: relaxedLimit, perIp: relaxedLimit },
  volunteerTransferRateLimit: relaxedLimit,
};

const verificationCodeRepository =
  new DrizzleInvitationVerificationCodeRepository({
    db: testDb,
    config: appConfig,
  });
const volunteerRepository = new DrizzleVolunteerRepository({ db: testDb });
const drizzleRedemptionRepository = new DrizzleRedemptionRepository({
  db: testDb,
  volunteerRepository,
});
const volunteerTransferRepository = new DrizzleVolunteerTransferRepository({
  db: testDb,
});
const securityLogRepository = new DrizzleSecurityLogRepository({
  db: testDb,
});
const unitOfWork = new DrizzleUnitOfWork({ db: testDb });
const {
  manager: invitationManager,
  ministryInvitationRepository,
  churchRepository,
  notifications,
  schedulingNotifications,
} = createMinistryInvitationTestHarness({ db: testDb });

/** Users and Volunteers `seedTwoChurchIdentityFixture` creates. */
const FIXTURE_USER_COUNT = 8;
let fixtureVolunteerCount = 0;
let app: FastifyTypedInstance | undefined;
let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  fixtureVolunteerCount = (await testDb.select().from(volunteer)).length;
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function createHarness({
  redemptionRepository = drizzleRedemptionRepository,
}: CreateHarnessInput = {}): Promise<RedemptionHttpHarness> {
  const identityGateway = new FaultInjectingIdentityGateway();
  const failureLog = new RecordingFailureLog();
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
  const redemptionManager = new DbRedemptionManager({
    churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
    churchRepository,
    identityGateway,
    invitationRepository: ministryInvitationRepository,
    invitationVerificationCodeManager: verificationCodeManager,
    redemptionRepository,
    securityLogRepository,
    unitOfWork,
    verificationCodeRepository,
    failureLog,
    membershipChanges: buildDrizzleMembershipChanges({ db: testDb }),
  });
  const volunteerTransferManager = new DbVolunteerTransferManager({
    churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
    churchModuleRepository: new DrizzleChurchModuleRepository({ db: testDb }),
    churchRepository,
    identityGateway,
    invitationRepository: ministryInvitationRepository,
    notifications,
    securityLogRepository,
    unitOfWork,
    volunteerRepository,
    volunteerTransferRepository,
    membershipChanges: buildDrizzleMembershipChanges({ db: testDb }),
  });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new RedemptionControllers({
    sessionGateway: testSessionGateway(),
    redemptionManager,
    volunteerTransferManager,
    config: suiteConfig,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
  return { app, identityGateway, failureLog };
}

interface MintInvitationInput {
  roleIds?: RoleId[];
}

/** A paired invitation: links and every public operation use its Church half. */
async function mintInvitation({
  roleIds = [RoleId.from(fixture.roleInMinistryOneA)],
}: MintInvitationInput = {}): Promise<InvitationRef> {
  const minted = await invitationManager.mint({
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email: `redemption-${fixture.churchA.slug}@fixture.test`,
    ministryAccessLevel: 'leader',
    roleIds,
  });
  if (!minted.churchInvitationId)
    throw new Error('Expected a paired invitation.');
  return { id: minted.id, churchInvitationId: minted.churchInvitationId };
}

async function nameOf(userId: string): Promise<string | undefined> {
  const [found] = await testDb
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId));
  return found?.name;
}

function redemptionUrl({ invitationId }: RedemptionUrlInput): string {
  return `/api/v1/redemption/church/${invitationId}`;
}

describe('Church invitation redemption HTTP boundary', () => {
  it('returns only the public preview fields for a valid chained invitation', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();

    const response = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: invitation.churchInvitationId }),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      email: `redemption-${fixture.churchA.slug}@fixture.test`,
      churchName: fixture.churchA.name,
      churchAccessLevel: 'member',
      expiresAt: expect.any(String),
      inviterName: await nameOf(fixture.adminA),
      ministry: {
        invitationId: invitation.id,
        name: expect.stringMatching(/^Worship /),
        ministryAccessLevel: 'leader',
        roleNames: [expect.stringMatching(/^Vocalist /)],
      },
      ministries: [
        {
          invitationId: invitation.id,
          name: expect.stringMatching(/^Worship /),
          ministryAccessLevel: 'leader',
          roleNames: [expect.stringMatching(/^Vocalist /)],
        },
      ],
    });
  });

  it('names no inviter who has left the Church, and still answers the invitation', async () => {
    const invitation = await mintInvitation();
    await testDb
      .delete(member)
      .where(
        and(
          eq(member.organizationId, fixture.churchA.id),
          eq(member.userId, fixture.adminA),
        ),
      );
    const { app } = await createHarness();

    const response = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: invitation.churchInvitationId }),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      churchName: fixture.churchA.name,
      inviterName: null,
    });
  });

  it('lists every pending Ministry half of the Church offer in the preview', async () => {
    const email = `redemption-${fixture.churchA.slug}@fixture.test`;
    const mintHalf = (
      ministryId: string,
      ministryAccessLevel: 'volunteer' | 'leader',
      roleIds: string[],
    ) =>
      invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(ministryId),
        inviterId: UserId.from(fixture.adminA),
        email,
        ministryAccessLevel,
        roleIds: roleIds.map((id) => RoleId.from(id)),
      });
    const volunteerHalf = await mintHalf(fixture.ministryOneA, 'volunteer', [
      fixture.roleInMinistryOneA,
    ]);
    const leaderHalf = await mintHalf(fixture.ministryTwoA, 'leader', []);
    const { app } = await createHarness();

    const response = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: leaderHalf.churchInvitationId ?? '' }),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().ministries).toHaveLength(2);
    expect(response.json().ministries).toEqual(
      expect.arrayContaining([
        {
          invitationId: volunteerHalf.id,
          name: expect.stringMatching(/^Worship /),
          ministryAccessLevel: 'volunteer',
          roleNames: [expect.stringMatching(/^Vocalist /)],
        },
        {
          invitationId: leaderHalf.id,
          name: expect.any(String),
          ministryAccessLevel: 'leader',
          roleNames: [],
        },
      ]),
    );
  });

  it('uses the identical unavailable response for missing, expired, canceled, rejected, and accepted invitations', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    const unavailableBodies = [
      (
        await app.inject({
          method: 'GET',
          url: redemptionUrl({
            invitationId: '00000000-0000-4000-8000-000000000000',
          }),
        })
      ).body,
    ];

    for (const state of [
      'expired',
      'canceled',
      'rejected',
      'accepted',
    ] as const) {
      await testDb
        .update(churchInvitation)
        .set(
          state === 'expired'
            ? { expiresAt: new Date('2000-01-01T00:00:00.000Z') }
            : { status: state },
        )
        .where(eq(churchInvitation.id, invitation.churchInvitationId));
      const response = await app.inject({
        method: 'GET',
        url: redemptionUrl({ invitationId: invitation.churchInvitationId }),
      });
      expect(response.statusCode).toBe(404);
      unavailableBodies.push(response.body);
      if (state === 'expired') {
        await testDb
          .update(churchInvitation)
          .set({ expiresAt: new Date(Date.now() + 60 * 60_000) })
          .where(eq(churchInvitation.id, invitation.churchInvitationId));
      }
    }

    expect(unavailableBodies).toEqual([
      '{"error":"INVITATION_UNAVAILABLE","message":"Este convite não está disponível."}',
      '{"error":"INVITATION_UNAVAILABLE","message":"Este convite não está disponível."}',
      '{"error":"INVITATION_UNAVAILABLE","message":"Este convite não está disponível."}',
      '{"error":"INVITATION_UNAVAILABLE","message":"Este convite não está disponível."}',
      '{"error":"INVITATION_UNAVAILABLE","message":"Este convite não está disponível."}',
    ]);
  });

  it('verifies the code before creating identity state and returns a terminal verification failure', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();

    const response = await app.inject({
      method: 'POST',
      url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
      payload: {
        name: 'Verification Failure',
        password: 'correct horse battery staple',
        code: '000000',
        idempotencyKey: '11111111-1111-4111-8111-111111111111',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'VERIFICATION_FAILED',
    });
    const users = await testDb.select().from(user);
    expect(users).toHaveLength(FIXTURE_USER_COUNT);
  });

  it('redeems through Fastify, persists every checkpoint, and returns the authenticated cookie', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    const codeResponse = await app.inject({
      method: 'POST',
      url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/code`,
    });
    expect(codeResponse.statusCode).toBe(200);

    const idempotencyKey = '22222222-2222-4222-8222-222222222222';
    const response = await app.inject({
      method: 'POST',
      url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
      payload: {
        name: 'Redeemed HTTP User',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ kind: 'full-success' });
    expect(response.headers['set-cookie']).toContain('session_token=');
    const email = `redemption-${fixture.churchA.slug}@fixture.test`;
    const [redeemedUser] = await testDb
      .select()
      .from(user)
      .where(eq(user.email, email));
    expect(redeemedUser).toBeDefined();
    if (!redeemedUser) throw new Error('Expected redeemed user.');
    const [churchMembership] = await testDb
      .select()
      .from(member)
      .where(
        and(
          eq(member.organizationId, fixture.churchA.id),
          eq(member.userId, redeemedUser.id),
        ),
      );
    expect(churchMembership).toBeDefined();
    const [activeSession] = await testDb
      .select()
      .from(session)
      .where(eq(session.userId, redeemedUser.id));
    expect(activeSession?.activeOrganizationId).toBe(fixture.churchA.id);
    const [createdVolunteer] = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.userId, redeemedUser.id));
    expect(createdVolunteer).toBeDefined();
    if (!createdVolunteer) throw new Error('Expected redeemed volunteer.');
    expect(response.json()).toEqual({
      kind: 'full-success',
      volunteerId: createdVolunteer.id,
    });
    const [membership] = await testDb
      .select({
        id: ministryMembership.id,
        ministryId: ministryMembership.ministryId,
        ministryAccessLevel: storedMinistryLevel,
      })
      .from(ministryMembership)
      .where(eq(ministryMembership.volunteerId, createdVolunteer.id));
    expect(membership?.ministryId).toBe(fixture.ministryOneA);
    expect(membership?.ministryAccessLevel).toBe('leader');
    if (!membership) throw new Error('Expected redeemed ministry membership.');
    const grants = await testDb
      .select()
      .from(ministryMembershipRole)
      .where(eq(ministryMembershipRole.ministryMembershipId, membership.id));
    expect(grants).toHaveLength(1);
    expect(grants[0]?.roleId).toBe(fixture.roleInMinistryOneA);
    const [acceptedMinistryInvitation] = await testDb
      .select({
        status: ministryInvitation.status,
        acceptedAt: ministryInvitation.acceptedAt,
      })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, invitation.id));
    expect(acceptedMinistryInvitation?.status).toBe('accepted');
    expect(acceptedMinistryInvitation?.acceptedAt).toBeInstanceOf(Date);
    const [acceptedChurch] = await testDb
      .select({
        acceptedAt: churchInvitation.acceptedAt,
        acceptedById: churchInvitation.acceptedById,
      })
      .from(churchInvitation)
      .where(eq(churchInvitation.id, invitation.churchInvitationId));
    expect(acceptedChurch?.acceptedById).toBe(redeemedUser.id);
    expect(acceptedChurch?.acceptedAt).toBeInstanceOf(Date);
    expect(
      await testDb
        .select()
        .from(outboxMessage)
        .where(eq(outboxMessage.correlationId, idempotencyKey)),
    ).toHaveLength(0);
  });

  it('joins a paired zero-Role leader with exactly one Volunteer and a leader Ministry Membership', async () => {
    const invitation = await mintInvitation({ roleIds: [] });
    const { app } = await createHarness();
    const url = redemptionUrl({ invitationId: invitation.churchInvitationId });
    await app.inject({ method: 'POST', url: `${url}/code` });

    const response = await app.inject({
      method: 'POST',
      url: `${url}/redeem`,
      payload: {
        name: 'Zero Role Leader',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '33333333-3333-4333-8333-333333333333',
      },
    });

    expect(response.json()).toMatchObject({ kind: 'full-success' });
    const [redeemedUser] = await testDb
      .select()
      .from(user)
      .where(eq(user.email, `redemption-${fixture.churchA.slug}@fixture.test`));
    if (!redeemedUser) throw new Error('Expected redeemed user.');
    const profiles = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.userId, redeemedUser.id));
    expect(profiles).toHaveLength(1);
    const memberships = await testDb
      .select({
        id: ministryMembership.id,
        ministryId: ministryMembership.ministryId,
        ministryAccessLevel: storedMinistryLevel,
      })
      .from(ministryMembership)
      .where(eq(ministryMembership.volunteerId, profiles[0]?.id ?? ''));
    expect(memberships).toEqual([
      expect.objectContaining({
        ministryId: fixture.ministryOneA,
        ministryAccessLevel: 'leader',
      }),
    ]);
    expect(
      await testDb
        .select()
        .from(ministryMembershipRole)
        .where(
          eq(
            ministryMembershipRole.ministryMembershipId,
            memberships[0]?.id ?? '',
          ),
        ),
    ).toEqual([]);
  });

  it('opens the availability check of a new person joining while the Ministry asks, with no availability_opened', async () => {
    const schedule = await seedAskableSchedule({
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
      roleId: fixture.roleInMinistryOneA,
      holderUserId: fixture.existingChurchMemberA,
    });
    const checkManager = buildAvailabilityCheckManager({
      db: testDb,
      notifications: schedulingNotifications,
    });
    await checkManager.askSchedule({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      cycleId: CycleId.from(schedule.cycle.id),
    });
    const invitation = await mintInvitation();
    await testDb.delete(outboxMessage);
    const { app } = await createHarness();
    const url = redemptionUrl({ invitationId: invitation.churchInvitationId });
    await app.inject({ method: 'POST', url: `${url}/code` });

    const response = await app.inject({
      method: 'POST',
      url: `${url}/redeem`,
      payload: {
        name: 'Late Joiner',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '44444444-4444-4444-8444-444444444444',
      },
    });

    expect(response.json()).toMatchObject({ kind: 'full-success' });
    const answers = await checkManager.listCycleCheckStatuses({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      cycleId: CycleId.from(schedule.cycle.id),
    });
    expect(answers.asked).toBe(2);
    expect(answers.statuses).toContainEqual(
      expect.objectContaining({
        volunteerName: 'Late Joiner',
        state: 'pending',
        shiftCount: 1,
      }),
    );
    expect(
      (await testDb.select().from(outboxMessage))
        .map((row) => row.payload as { kind: string })
        .filter(({ kind }) => kind === 'availability_opened'),
    ).toEqual([]);
  });

  it('grants nothing for an old verification code once the Church Invitation was revoked with its last half', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });
    await invitationManager.revoke({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: invitation.id as never,
      callerId: UserId.from(fixture.adminA),
    });

    const preview = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: invitation.churchInvitationId }),
    });
    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Revoked Invitee',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '66666666-6666-4666-8666-666666666666',
      },
    });

    expect(preview.statusCode).toBe(404);
    expect(preview.json().error).toBe('INVITATION_UNAVAILABLE');
    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await testDb.select().from(user)).toHaveLength(FIXTURE_USER_COUNT);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'canceled',
      ministry: 'canceled',
    });
  });

  it('grants nothing for an old verification code once a ChurchAdmin revoked the whole Church offer', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });
    // A direct Church revoke addresses an admin offer: upgrade the pair first.
    await invitationManager.mintAdmin({
      churchId: ChurchId.from(fixture.churchA.id),
      inviterId: UserId.from(fixture.adminA),
      email: `redemption-${fixture.churchA.slug}@fixture.test`,
    });
    expect(
      await invitationManager.revokeChurch({
        churchId: ChurchId.from(fixture.churchA.id),
        churchInvitationId: invitation.churchInvitationId as string,
        callerId: UserId.from(fixture.adminA),
      }),
    ).toBe(true);

    const preview = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: invitation.churchInvitationId }),
    });
    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Revoked Invitee',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '88888888-8888-4888-8888-888888888888',
      },
    });

    expect(preview.statusCode).toBe(404);
    expect(preview.json().error).toBe('INVITATION_UNAVAILABLE');
    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await testDb.select().from(user)).toHaveLength(FIXTURE_USER_COUNT);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'canceled',
      ministry: 'canceled',
    });
  });

  it('never revives a Church Invitation revoked while a new person is joining', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const revoking = unitOfWork.run(async (tx) => {
      await revokeMinistryHalf({
        repo: ministryInvitationRepository,
        churchId: ChurchId.from(fixture.churchA.id),
        ministryInvitationId: invitation.id,
        churchInvitationId: invitation.churchInvitationId,
        revocation: {
          actorId: UserId.from(fixture.adminA),
          at: new Date(),
          reason: 'manual',
        },
        tx,
      });
      locked.resolve();
      await release.promise;
    });
    await locked.promise;

    const joining = redeem({
      app,
      invitation,
      payload: {
        name: 'Racing Invitee',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '77777777-7777-4777-8777-777777777777',
      },
    });
    await untilLockWait();
    release.resolve();
    await revoking;
    const response = await joining;

    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await testDb.select().from(user)).toHaveLength(FIXTURE_USER_COUNT);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'canceled',
      ministry: 'canceled',
    });
  });

  it('serializes duplicate submissions so only the request that consumes the code creates grants', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await app.inject({
      method: 'POST',
      url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/code`,
    });
    const basePayload = {
      name: 'Concurrent HTTP User',
      password: 'correct horse battery staple',
      code: '123456',
    };

    const responses = await Promise.all([
      app.inject({
        method: 'POST',
        url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
        payload: {
          ...basePayload,
          idempotencyKey: '44444444-4444-4444-8444-444444444444',
        },
      }),
      app.inject({
        method: 'POST',
        url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
        payload: {
          ...basePayload,
          idempotencyKey: '55555555-5555-4555-8555-555555555555',
        },
      }),
    ]);

    const outcomes = responses.map((response) => response.json());
    expect(
      outcomes.filter((outcome) => outcome.kind === 'full-success'),
    ).toHaveLength(1);
    expect(
      outcomes.filter(
        (outcome) =>
          outcome.kind === 'terminal-failure' &&
          outcome.reason === 'VERIFICATION_FAILED',
      ),
    ).toHaveLength(1);
    const email = `redemption-${fixture.churchA.slug}@fixture.test`;
    const [redeemedUser] = await testDb
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email));
    if (!redeemedUser) throw new Error('Expected one redeemed user.');
    expect(
      await testDb
        .select()
        .from(volunteer)
        .where(eq(volunteer.userId, redeemedUser.id)),
    ).toHaveLength(1);
  });

  it('answers a same-key retry after commit, and a concurrent same-key twin, with the original success', async () => {
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await app.inject({
      method: 'POST',
      url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/code`,
    });
    const payload = {
      name: 'Retried HTTP User',
      password: 'correct horse battery staple',
      code: '123456',
      idempotencyKey: '99999999-9999-4999-8999-999999999991',
    };
    const redeem = () =>
      app.inject({
        method: 'POST',
        url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
        payload,
      });

    const concurrent = await Promise.all([redeem(), redeem()]);
    const retry = await redeem();

    for (const response of [...concurrent, retry]) {
      expect(response.json()).toMatchObject({ kind: 'full-success' });
      expect(response.headers['set-cookie']).toContain('session_token=');
    }
    const email = `redemption-${fixture.churchA.slug}@fixture.test`;
    expect(
      await testDb.select().from(user).where(eq(user.email, email)),
    ).toHaveLength(1);
  });

  it.each([
    {
      fault: 'after-account',
      reason: 'IDENTITY_FAILED',
    },
    {
      fault: 'after-church-admission',
      reason: 'IDENTITY_FAILED',
    },
    {
      fault: 'after-ministry-grant',
      reason: 'MINISTRY_ACCEPTANCE_FAILED',
    },
  ] as const)('rolls back every new-person write on a failure $fault and lets the same invitation retry', async ({
    fault,
    reason,
  }) => {
    const invitation = await mintInvitation();
    const failingRepository = new FailOnceAfterCheckpointThreeRepository({
      delegate: drizzleRedemptionRepository,
    });
    failingRepository.failNextAcceptance = fault === 'after-ministry-grant';
    const { app, identityGateway, failureLog } = await createHarness({
      redemptionRepository: failingRepository,
    });
    if (fault !== 'after-ministry-grant') identityGateway.failNext = fault;
    await requestCode({ invitationId: invitation.churchInvitationId });
    const idempotencyKey = '33333333-3333-4333-8333-333333333333';
    const payload = {
      name: 'Retry HTTP User',
      password: 'correct horse battery staple',
      code: '123456',
      idempotencyKey,
    };

    const firstResponse = await redeem({ app, invitation, payload });

    expect(firstResponse.json()).toEqual({
      kind: 'retryable-failure',
      reason,
    });
    expect(firstResponse.headers['set-cookie']).toBeUndefined();
    expect(await testDb.select().from(user)).toHaveLength(FIXTURE_USER_COUNT);
    expect(
      await testDb
        .select()
        .from(account)
        .where(eq(account.providerId, 'credential')),
    ).toHaveLength(0);
    expect(await testDb.select().from(session)).toHaveLength(0);
    expect(await testDb.select().from(volunteer)).toHaveLength(
      fixtureVolunteerCount,
    );
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'pending',
      ministry: 'pending',
    });
    expect(failureLog.entries).toEqual([
      {
        reason,
        churchInvitationId: invitation.churchInvitationId,
        ministryInvitationId: invitation.id,
        correlationId: idempotencyKey,
        errorName: 'Error',
      },
    ]);
    expect(JSON.stringify(failureLog.entries)).not.toMatch(
      /correct horse|123456|session_token/,
    );

    const retryResponse = await redeem({
      app,
      invitation,
      payload: { ...payload, name: 'Corrected Retry User' },
    });
    expect(retryResponse.json()).toMatchObject({ kind: 'full-success' });
    expect(retryResponse.headers['set-cookie']).toContain('session_token=');
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'accepted',
      ministry: 'accepted',
    });
    const redeemedUser = await findInvitedUser();
    expect(redeemedUser.name).toBe('Corrected Retry User');
    expect(
      await testDb
        .select()
        .from(volunteer)
        .where(eq(volunteer.userId, redeemedUser.id)),
    ).toHaveLength(1);
  });

  it('refuses a verified recipient who already has a login, leaving that User untouched', async () => {
    const invitation = await mintInvitation();
    const existing = await buildUser({
      db: testDb,
      id: crypto.randomUUID(),
      name: 'Already Registered',
      email: invitedEmail(),
    });
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });

    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Someone Else',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '66666666-6666-4666-8666-666666666666',
      },
    });

    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'EMAIL_ALREADY_REGISTERED',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await findInvitedUser()).toEqual(existing);
    expect(await testDb.select().from(session)).toHaveLength(0);
    expect(
      await testDb.select().from(member).where(eq(member.userId, existing.id)),
    ).toHaveLength(0);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'pending',
      ministry: 'pending',
    });
  });

  it('refuses a paired new person into an archived Ministry, leaving no User, session or grant', async () => {
    const invitation = await mintInvitation();
    await testDb
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, fixture.ministryOneA));
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });

    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Late Joiner',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '77777777-7777-4777-8777-777777777777',
      },
    });

    expect(response.json()).toEqual({
      kind: 'retryable-failure',
      reason: 'MINISTRY_ACCEPTANCE_FAILED',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(
      await testDb.select().from(user).where(eq(user.email, invitedEmail())),
    ).toHaveLength(0);
    expect(await testDb.select().from(session)).toHaveLength(0);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'pending',
      ministry: 'pending',
    });
  });

  it('refuses a paired new person whose minted Role was archived since, leaving no User, session or grant', async () => {
    const invitation = await mintInvitation();
    await testDb
      .update(role)
      .set({ archivedAt: new Date() })
      .where(eq(role.id, fixture.roleInMinistryOneA));
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });

    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Late Joiner',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '77777777-7777-4777-8777-777777777777',
      },
    });

    expect(response.json()).toEqual({
      kind: 'retryable-failure',
      reason: 'MINISTRY_ACCEPTANCE_FAILED',
    });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(
      await testDb.select().from(user).where(eq(user.email, invitedEmail())),
    ).toHaveLength(0);
    expect(await testDb.select().from(session)).toHaveLength(0);
    expect(await invitationStatuses({ invitation })).toEqual({
      church: 'pending',
      ministry: 'pending',
    });
  });

  it('refuses to mint a new invitation into an archived Ministry', async () => {
    await testDb
      .update(ministry)
      .set({ deletedAt: new Date() })
      .where(eq(ministry.id, fixture.ministryOneA));

    await expect(mintInvitation()).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await testDb.select().from(ministryInvitation)).toHaveLength(0);
  });

  it('preserves a User that a concurrent signup commits mid-join', async () => {
    const invitation = await mintInvitation();
    const { app, identityGateway } = await createHarness();
    const racingUserId = crypto.randomUUID();
    identityGateway.beforeAccount = async () => {
      identityGateway.beforeAccount = undefined;
      await buildUser({
        db: testDb,
        id: racingUserId,
        name: 'Racing Signup',
        email: invitedEmail(),
      });
    };
    await requestCode({ invitationId: invitation.churchInvitationId });

    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Second Signup',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '77777777-7777-4777-8777-777777777777',
      },
    });

    expect(response.json()).toEqual({
      kind: 'terminal-failure',
      reason: 'EMAIL_ALREADY_REGISTERED',
    });
    const preserved = await findInvitedUser();
    expect(preserved).toMatchObject({
      id: racingUserId,
      name: 'Racing Signup',
    });
  });

  it.each([
    99, 100, 101,
  ])('admits a new person into a Church that already has %i Church Members', async (memberCount) => {
    await seedChurchMembers({ total: memberCount });
    const invitation = await mintInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: invitation.churchInvitationId });

    const response = await redeem({
      app,
      invitation,
      payload: {
        name: 'Large Church Joiner',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '88888888-8888-4888-8888-888888888888',
      },
    });

    expect(response.json()).toMatchObject({ kind: 'full-success' });
    expect(
      await testDb
        .select()
        .from(member)
        .where(eq(member.organizationId, fixture.churchA.id)),
    ).toHaveLength(memberCount + 1);
  });
});

interface RedeemInput {
  app: FastifyTypedInstance;
  invitation: InvitationRef;
  payload: Record<string, string>;
}

interface InvitationRef {
  id: string;
  churchInvitationId: string;
}

interface RequestCodeInput {
  invitationId: string;
}

interface InvitationStatusesInput {
  invitation: InvitationRef;
}

interface InvitationStatuses {
  church: string | undefined;
  ministry: string | undefined;
}

interface SeedChurchMembersInput {
  total: number;
  churchId?: string;
}

/**
 * Resolves once another connection is queued behind a lock. Probes on its own
 * connection: the two-connection test pool is busy with the racing transactions.
 */
async function untilLockWait(): Promise<void> {
  const probe = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await probe.connect();
  try {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const { rows } = await probe.query<{ waiting: number }>(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if ((rows[0]?.waiting ?? 0) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('No connection ever waited on a lock');
  } finally {
    await probe.end();
  }
}

async function redeem({ app, invitation, payload }: RedeemInput) {
  return app.inject({
    method: 'POST',
    url: `${redemptionUrl({ invitationId: invitation.churchInvitationId })}/redeem`,
    payload,
  });
}

async function requestCode({ invitationId }: RequestCodeInput): Promise<void> {
  const response = await app?.inject({
    method: 'POST',
    url: `${redemptionUrl({ invitationId })}/code`,
  });
  expect(response?.statusCode).toBe(200);
}

function invitedEmail(): string {
  return `redemption-${fixture.churchA.slug}@fixture.test`;
}

async function findInvitedUser() {
  const [found] = await testDb
    .select()
    .from(user)
    .where(eq(user.email, invitedEmail()));
  if (!found) throw new Error('Expected the invited User.');
  return found;
}

async function invitationStatuses({
  invitation,
}: InvitationStatusesInput): Promise<InvitationStatuses> {
  const [ministry] = await testDb
    .select({
      status: ministryInvitation.status,
      churchInvitationId: ministryInvitation.churchInvitationId,
    })
    .from(ministryInvitation)
    .where(eq(ministryInvitation.id, invitation.id));
  const churchInvitationId = ministry?.churchInvitationId ?? '';
  const [church] = await testDb
    .select({ status: churchInvitation.status })
    .from(churchInvitation)
    .where(eq(churchInvitation.id, churchInvitationId));
  return { church: church?.status, ministry: ministry?.status };
}

/** Tops Church A up to `total` Church Members with shared builders. */
async function seedChurchMembers({
  total,
  churchId = fixture.churchA.id,
}: SeedChurchMembersInput): Promise<void> {
  const existing = await testDb
    .select({ id: member.id })
    .from(member)
    .where(eq(member.organizationId, churchId));
  for (let index = existing.length; index < total; index += 1) {
    const userId = crypto.randomUUID();
    await buildUser({
      db: testDb,
      id: userId,
      name: `Bulk Member ${index}`,
      email: `bulk-${index}@fixture.test`,
    });
    await buildChurchMembership({
      db: testDb,
      churchId,
      userId,
      accessLevel: 'member',
    });
  }
}

const PLAIN_ADMIN_EMAIL = 'first-admin@plain.test';

interface ProvisionedPlainInvitation {
  churchId: string;
  churchName: string;
  invitationId: string;
  redemptionPath: string;
}

/** The Platform Operator's real provisioning: a Church and its unredeemed first-admin invitation. */
async function provisionPlainInvitation(): Promise<ProvisionedPlainInvitation> {
  const suffix = crypto.randomUUID().slice(0, 8);
  const runtimeEnvironment = 'staging';
  const connected = {
    environment: runtimeEnvironment,
    database: 'church_staging',
    role: 'church_staging',
  };
  await runOperatorCommand({
    db: testDb,
    billing: operatorBilling,
    connected,
    argv: ['setup-identity', '--environment', runtimeEnvironment],
  });
  const provisioned = await runOperatorCommand({
    db: testDb,
    billing: operatorBilling,
    connected,
    argv: [
      'provision-church',
      '--environment',
      runtimeEnvironment,
      '--name',
      'Plain Grace Church',
      '--slug',
      `plain-grace-${suffix}`,
      '--admin-email',
      PLAIN_ADMIN_EMAIL,
      '--reason',
      'Test: provision a Church',
    ],
  });
  if (!provisioned) throw new Error('Expected a provisioned Church.');
  const { church, invitationId, redemptionPath } = provisioned;
  return {
    churchId: church.id,
    churchName: church.name,
    invitationId,
    redemptionPath,
  };
}

interface RedeemPlainInput {
  app: FastifyTypedInstance;
  invitationId: string;
  idempotencyKey: string;
  name?: string;
}

async function redeemPlain({
  app,
  invitationId,
  idempotencyKey,
  name = 'First Admin',
}: RedeemPlainInput) {
  return app.inject({
    method: 'POST',
    url: `${redemptionUrl({ invitationId })}/redeem`,
    payload: {
      name,
      password: 'correct horse battery staple',
      code: '123456',
      idempotencyKey,
    },
  });
}

async function findPlainAdmin() {
  const [found] = await testDb
    .select()
    .from(user)
    .where(eq(user.email, PLAIN_ADMIN_EMAIL));
  return found;
}

const SECOND_ADMIN_EMAIL = 'second-admin@plain.test';

/** A second admin offer of a Church whose first one may still be open. */
async function inviteSecondAdmin(churchId: string): Promise<string> {
  const id = crypto.randomUUID();
  await buildChurchInvitation({
    db: testDb,
    id,
    churchId,
    email: SECOND_ADMIN_EMAIL,
    accessLevel: 'admin',
    inviterId: fixture.adminA,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60_000),
  });
  return id;
}

function churchGrantsOf(churchId: string) {
  return testDb
    .select({ email: user.email, role: accessGrant.role })
    .from(accessGrant)
    .innerJoin(user, eq(user.id, accessGrant.userId))
    .where(eq(accessGrant.churchId, churchId))
    .orderBy(asc(user.email));
}

describe('plain first-admin Church Invitation over HTTP', () => {
  it('previews the printed first-admin link without a Ministry', async () => {
    const plain = await provisionPlainInvitation();
    const { app } = await createHarness();
    // The printed web path maps one-to-one onto the public API route.
    const response = await app.inject({
      method: 'GET',
      url: plain.redemptionPath.replace(
        '/invitations/church/',
        '/api/v1/redemption/church/',
      ),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      email: PLAIN_ADMIN_EMAIL,
      churchName: plain.churchName,
      churchAccessLevel: 'admin',
      expiresAt: expect.any(String),
      // The Platform Operator who set the Church up is nobody the invitee knows.
      inviterName: null,
      ministries: [],
    });
  });

  it('expires the provisioned invitation after the configured Church Invitation lifetime', async () => {
    const plain = await provisionPlainInvitation();
    const { app } = await createHarness();

    const response = await app.inject({
      method: 'GET',
      url: redemptionUrl({ invitationId: plain.invitationId }),
    });

    const expiresInMs = Date.parse(response.json().expiresAt) - Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60_000;
    expect(expiresInMs).toBeGreaterThan(sevenDaysMs - 60_000);
    expect(expiresInMs).toBeLessThanOrEqual(sevenDaysMs);
  });

  it('joins as the first ChurchAdmin with no Volunteer and an active session', async () => {
    const plain = await provisionPlainInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: plain.invitationId });

    const response = await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey: '99999999-9999-4999-8999-999999999999',
    });

    expect(response.json()).toEqual({
      kind: 'full-success',
      volunteerId: null,
    });
    expect(response.headers['set-cookie']).toContain('session_token=');
    const admin = await findPlainAdmin();
    if (!admin) throw new Error('Expected the first admin.');
    const memberships = await testDb
      .select({ organizationId: member.organizationId, role: storedChurchRole })
      .from(member)
      .where(eq(member.userId, admin.id));
    expect(memberships).toEqual([
      { organizationId: plain.churchId, role: 'owner' },
    ]);
    expect(
      await testDb
        .select()
        .from(volunteer)
        .where(eq(volunteer.userId, admin.id)),
    ).toHaveLength(0);
    const [activeSession] = await testDb
      .select()
      .from(session)
      .where(eq(session.userId, admin.id));
    expect(activeSession?.activeOrganizationId).toBe(plain.churchId);
    const [accepted] = await testDb
      .select({
        status: churchInvitation.status,
        acceptedAt: churchInvitation.acceptedAt,
        acceptedById: churchInvitation.acceptedById,
      })
      .from(churchInvitation)
      .where(eq(churchInvitation.id, plain.invitationId));
    expect(accepted?.status).toBe('accepted');
    // The closure facts commit with the acceptance.
    expect(accepted?.acceptedById).toBe(admin.id);
    expect(accepted?.acceptedAt).toBeInstanceOf(Date);
  });

  it.each([
    'after-account',
    'after-church-admission',
    'after-church-grant',
  ] as const)('rolls back a plain join that fails %s and lets the same invitation retry', async (fault) => {
    const plain = await provisionPlainInvitation();
    const { app, identityGateway } = await createHarness();
    identityGateway.failNext = fault;
    await requestCode({ invitationId: plain.invitationId });
    const idempotencyKey = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    const first = await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey,
    });

    expect(first.json()).toEqual({
      kind: 'retryable-failure',
      reason: 'IDENTITY_FAILED',
    });
    expect(first.headers['set-cookie']).toBeUndefined();
    expect(await findPlainAdmin()).toBeUndefined();
    expect(await testDb.select().from(session)).toHaveLength(0);
    expect(
      await testDb
        .select()
        .from(member)
        .where(eq(member.organizationId, plain.churchId)),
    ).toHaveLength(0);
    expect(await churchGrantsOf(plain.churchId)).toEqual([]);
    const [offer] = await testDb
      .select({
        status: churchInvitation.status,
        acceptedAt: churchInvitation.acceptedAt,
      })
      .from(churchInvitation)
      .where(eq(churchInvitation.id, plain.invitationId));
    expect(offer).toEqual({ status: 'pending', acceptedAt: null });

    const retry = await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey,
    });
    expect(retry.json()).toEqual({ kind: 'full-success', volunteerId: null });
    expect(await churchGrantsOf(plain.churchId)).toEqual([
      { email: PLAIN_ADMIN_EMAIL, role: 'owner' },
    ]);
  });

  it('makes the second admin of a new Church an Admin', async () => {
    const plain = await provisionPlainInvitation();
    const second = await inviteSecondAdmin(plain.churchId);
    const { app } = await createHarness();

    for (const invitationId of [plain.invitationId, second]) {
      await requestCode({ invitationId });
      const response = await redeemPlain({
        app,
        invitationId,
        idempotencyKey: crypto.randomUUID(),
      });
      expect(response.json().kind).toBe('full-success');
    }

    expect(await churchGrantsOf(plain.churchId)).toEqual([
      { email: PLAIN_ADMIN_EMAIL, role: 'owner' },
      { email: SECOND_ADMIN_EMAIL, role: 'admin' },
    ]);
  });

  it('makes one Owner and one Admin of two people who accept at once', async () => {
    const plain = await provisionPlainInvitation();
    const second = await inviteSecondAdmin(plain.churchId);
    const { app, identityGateway } = await createHarness();
    await requestCode({ invitationId: plain.invitationId });
    await requestCode({ invitationId: second });
    const watcher = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await watcher.connect();
    // Whoever is granted first commits only once the other waits for the Church.
    identityGateway.afterGrant = async () => {
      identityGateway.afterGrant = undefined;
      await expect
        .poll(async () => {
          const { rowCount } = await watcher.query(
            `select 1 from pg_stat_activity where datname = current_database()
               and wait_event_type = 'Lock'
               and query ilike '%from "church"%for no key update%'`,
          );
          return rowCount;
        })
        .toBe(1);
    };

    const responses = await Promise.all(
      [plain.invitationId, second].map((invitationId) =>
        redeemPlain({
          app,
          invitationId,
          idempotencyKey: crypto.randomUUID(),
        }),
      ),
    );
    await watcher.end();

    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(responses.map((response) => response.json().kind)).toEqual([
      'full-success',
      'full-success',
    ]);
    const roles = (await churchGrantsOf(plain.churchId)).map(
      ({ role }) => role,
    );
    expect(roles).toHaveLength(2);
    expect(roles).toEqual(expect.arrayContaining(['owner', 'admin']));
  });

  it('makes an accepting admin only an Admin while the Owner is missing and an Admin is there', async () => {
    const plain = await provisionPlainInvitation();
    await testDb.insert(member).values({
      id: 'standing-admin',
      organizationId: plain.churchId,
      userId: fixture.adminB,
    });
    await testDb.insert(accessGrant).values({
      churchId: plain.churchId,
      userId: fixture.adminB,
      role: 'admin',
    });
    const { app } = await createHarness();
    await requestCode({ invitationId: plain.invitationId });

    const response = await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey: crypto.randomUUID(),
    });

    expect(response.json().kind).toBe('full-success');
    const grants = await churchGrantsOf(plain.churchId);
    expect(grants.map(({ role }) => role)).toEqual(['admin', 'admin']);
  });

  it('keeps the Better Auth role a plain membership for an Owner', async () => {
    const plain = await provisionPlainInvitation();
    const { app } = await createHarness();
    await requestCode({ invitationId: plain.invitationId });
    await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey: crypto.randomUUID(),
    });

    const rows = await testDb
      .select({ betterAuthRole: member.betterAuthRole })
      .from(member)
      .where(eq(member.organizationId, plain.churchId));
    expect(rows).toEqual([{ betterAuthRole: 'member' }]);
  });

  it.each([
    99, 100, 101,
  ])('admits the plain invitee into a Church that already has %i Church Members', async (memberCount) => {
    const plain = await provisionPlainInvitation();
    await seedChurchMembers({ total: memberCount, churchId: plain.churchId });
    const { app } = await createHarness();
    await requestCode({ invitationId: plain.invitationId });

    const response = await redeemPlain({
      app,
      invitationId: plain.invitationId,
      idempotencyKey: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });

    expect(response.json()).toEqual({
      kind: 'full-success',
      volunteerId: null,
    });
    expect(
      await testDb
        .select()
        .from(member)
        .where(eq(member.organizationId, plain.churchId)),
    ).toHaveLength(memberCount + 1);
  });
});

describe('admin Church Invitations from the Invite dialog over HTTP (Spec 15)', () => {
  const email = 'invited-admin@fixture.test';
  const churchId = () => ChurchId.from(fixture.churchA.id);
  const inviterId = () => UserId.from(fixture.adminA);

  const inviteAdmin = () =>
    invitationManager.mintAdmin({
      churchId: churchId(),
      inviterId: inviterId(),
      email,
    });
  const inviteLeader = () =>
    invitationManager.mint({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: inviterId(),
      email,
      ministryAccessLevel: 'leader',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

  async function redeem(churchInvitationId: string) {
    const { app } = await createHarness();
    const url = redemptionUrl({ invitationId: churchInvitationId });
    const remoteAddress = '203.0.113.7';
    await app.inject({ method: 'POST', url: `${url}/code`, remoteAddress });
    const response = await app.inject({
      method: 'POST',
      url: `${url}/redeem`,
      remoteAddress,
      payload: {
        name: 'Invited Admin',
        password: 'correct horse battery staple',
        code: '123456',
        idempotencyKey: '44444444-4444-4444-8444-444444444444',
      },
    });
    expect(response.json()).toMatchObject({ kind: 'full-success' });
    const [redeemed] = await testDb
      .select()
      .from(user)
      .where(eq(user.email, email));
    if (!redeemed) throw new Error('Expected the redeemed User.');
    const memberships = await testDb
      .select({ organizationId: member.organizationId, role: storedChurchRole })
      .from(member)
      .where(eq(member.userId, redeemed.id));
    const profiles = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.userId, redeemed.id));
    const [profile] = profiles;
    const ministryGrants = !profile
      ? []
      : await testDb
          .select({
            ministryId: ministryMembership.ministryId,
            ministryAccessLevel: storedMinistryLevel,
          })
          .from(ministryMembership)
          .where(eq(ministryMembership.volunteerId, profile.id));
    return { memberships, profiles, ministryGrants };
  }

  it('joins a plain admin invitee as ChurchAdmin with no Volunteer profile', async () => {
    const { churchInvitationId } = await inviteAdmin();

    const { memberships, profiles } = await redeem(churchInvitationId);

    expect(memberships).toEqual([
      { organizationId: fixture.churchA.id, role: 'admin' },
    ]);
    expect(profiles).toEqual([]);
  });

  it.each([
    ['Ministry first, then admin (upgrade)', 'upgrade'],
    ['admin first, then Ministry (reuse)', 'reuse'],
  ])('grants admin plus the intended Ministry leadership for %s', async (_label, order) => {
    let churchInvitationId: string;
    if (order === 'upgrade') {
      await inviteLeader();
      const upgraded = await inviteAdmin();
      expect(upgraded.outcome).toBe('upgraded');
      churchInvitationId = upgraded.churchInvitationId;
    } else {
      ({ churchInvitationId } = await inviteAdmin());
      await inviteLeader();
    }

    const { memberships, profiles, ministryGrants } =
      await redeem(churchInvitationId);

    expect(memberships).toEqual([
      { organizationId: fixture.churchA.id, role: 'admin' },
    ]);
    expect(profiles).toHaveLength(1);
    expect(ministryGrants).toEqual([
      { ministryId: fixture.ministryOneA, ministryAccessLevel: 'leader' },
    ]);
  });
  it('grants every pending sibling half of the Church offer through the one Volunteer profile', async () => {
    await invitationManager.mint({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: inviterId(),
      email,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    await invitationManager.mint({
      churchId: churchId(),
      ministryId: MinistryId.from(fixture.ministryTwoA),
      inviterId: inviterId(),
      email,
      ministryAccessLevel: 'leader',
      roleIds: [],
    });
    const { churchInvitationId } = await inviteAdmin();

    const { memberships, profiles, ministryGrants } =
      await redeem(churchInvitationId);

    expect(memberships).toEqual([
      { organizationId: fixture.churchA.id, role: 'admin' },
    ]);
    expect(profiles).toHaveLength(1);
    expect(ministryGrants).toHaveLength(2);
    expect(ministryGrants).toEqual(
      expect.arrayContaining([
        { ministryId: fixture.ministryOneA, ministryAccessLevel: 'volunteer' },
        { ministryId: fixture.ministryTwoA, ministryAccessLevel: 'leader' },
      ]),
    );
    const accepted = await testDb
      .select({ status: ministryInvitation.status })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.churchInvitationId, churchInvitationId));
    expect(accepted).toEqual([{ status: 'accepted' }, { status: 'accepted' }]);
  });
});
