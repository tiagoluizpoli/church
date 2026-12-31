import { appConfig } from '@church/app-config';
import * as schema from '@church/db';
import {
  invitation as churchInvitation,
  member,
  ministryInvitation,
  ministryMembership,
  outboxMessage,
  session,
  user,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { env } from '@church/env/server';
import { fromDate, parseCalendarDay, parseInstant } from '@lunalabs/time';
import { makeSignature } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import { auth, createServerAuth } from '@/main/di/server-auth';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { InvitationVerificationCodeManager } from '@/modules/core/application/invitation-verification-code-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { ChurchInvitationId } from '@/modules/core/domain/branded-ids/church-invitation-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UndoKey } from '@/modules/core/domain/branded-ids/undo-key';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { AddChurchMemberInsteadError } from '@/modules/core/domain/errors/add-church-member-instead';
import { InvitationNotPendingError } from '@/modules/core/domain/errors/invitation-not-pending';
import { InviteeAlreadyChurchMemberError } from '@/modules/core/domain/errors/invitee-already-church-member';
import { MinistryGrantWithoutChurchMembershipError } from '@/modules/core/domain/errors/ministry-grant-without-church-membership';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleInvitationVerificationCodeRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleSecurityLogRepository } from '@/modules/core/infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { BetterAuthRedemptionIdentityGateway } from '@/modules/core/infrastructure/services/better-auth-redemption-identity-gateway';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipations,
} from '@/seeds/builders/scheduling';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  restoreWatchedCalls,
  watchCall,
} from '@/tests/test-support/held-calls';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';

/**
 * Real redemption (Better Auth included) racing real management revokes.
 * Each race parks one side at a repository call while it holds its locks,
 * so the interleaving is deterministic rather than left to timing.
 */
const INVITEE_EMAIL = 'racer@invitee.test';

// Two parked transactions plus the reads around them outgrow the shared pool.
const racePool = new pg.Pool({
  connectionString: getIntegrationDatabaseUrl(),
  max: 6,
});
const raceDb = drizzle(racePool, { schema });
afterAll(() => racePool.end());

const redemptionRepository = new DrizzleRedemptionRepository({
  db: raceDb,
  volunteerRepository: new DrizzleVolunteerRepository({ db: raceDb }),
});
const harness = createMinistryInvitationTestHarness({ db: raceDb });
const { manager: invitationManager, ministryInvitationRepository } = harness;
const verificationCodeRepository =
  new DrizzleInvitationVerificationCodeRepository({
    db: raceDb,
    config: appConfig,
  });
const redemptionManager = new DbRedemptionManager({
  churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
  churchRepository: harness.churchRepository,
  identityGateway: new BetterAuthRedemptionIdentityGateway({
    auth,
    createTransactionAuth: createServerAuth,
  }),
  invitationRepository: ministryInvitationRepository,
  invitationVerificationCodeManager: new InvitationVerificationCodeManager({
    churchIdentity: nullChurchIdentity,
    repository: verificationCodeRepository,
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    generateCode: () => '123456',
    verificationCodeSecret: 'test-secret',
    config: appConfig,
  }),
  redemptionRepository,
  securityLogRepository: new DrizzleSecurityLogRepository({ db: raceDb }),
  unitOfWork: new DrizzleUnitOfWork({ db: raceDb }),
  verificationCodeRepository,
  failureLog: { record: () => {} },
  membershipChanges: buildDrizzleMembershipChanges({ db: raceDb }),
});

const planningEventManager = new DbPlanningEventManager({
  cycleEventGenerator: new CycleEventGenerator(),
  calendarChanges: buildDrizzleCalendarChanges({ db: raceDb }),
  cycleRepository: new DrizzleCycleRepository({ db: raceDb }),
  eventRepository: new DrizzlePlanningEventRepository({ db: raceDb }),
  precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db: raceDb }),
  templateRepository: new DrizzleEventTemplateRepository({ db: raceDb }),
  churchRepository: harness.churchRepository,
  unitOfWork: new DrizzleUnitOfWork({ db: raceDb }),
  eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db: raceDb }),
});

let fixture: TwoChurchIdentityFixture;
let churchId: ChurchId;
let adminId: UserId;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  churchId = ChurchId.from(fixture.churchA.id);
  adminId = UserId.from(fixture.adminA);
});

afterEach(() => {
  restoreWatchedCalls();
  vi.restoreAllMocks();
});

interface Invitee {
  userId: UserId;
  sessionCookie: string;
}

/** The invited address signs up outside the offer, so it redeems as an existing User. */
async function signedInInvitee(): Promise<Invitee> {
  const userId = crypto.randomUUID();
  await testDb.insert(user).values({
    id: userId,
    name: 'Racer',
    email: INVITEE_EMAIL,
    emailVerified: true,
  });
  const token = crypto.randomUUID();
  await testDb.insert(session).values({
    id: crypto.randomUUID(),
    token,
    userId,
    expiresAt: new Date(Date.now() + 60 * 60_000),
  });
  const signature = await makeSignature(token, env.BETTER_AUTH_SECRET);
  return {
    userId: UserId.from(userId),
    sessionCookie: `better-auth.session_token=${token}.${signature}`,
  };
}

/** Worship (volunteer, one Role) and, optionally, Ministry Two (leader) halves of one Church Invitation. */
async function sharedOffer({ halves }: { halves: 1 | 2 }) {
  const worship = await invitationManager.mint({
    churchId,
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: adminId,
    email: INVITEE_EMAIL,
    ministryAccessLevel: 'volunteer',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
  const second =
    halves === 2
      ? await invitationManager.mint({
          churchId,
          ministryId: MinistryId.from(fixture.ministryTwoA),
          inviterId: adminId,
          email: INVITEE_EMAIL,
          ministryAccessLevel: 'leader',
          roleIds: [],
        })
      : undefined;
  return {
    churchInvitationId: worship.churchInvitationId as string,
    worshipId: MinistryInvitationId.from(worship.id),
    secondId: second ? MinistryInvitationId.from(second.id) : undefined,
  };
}

/** A promise the test resolves to let a parked transaction continue. */
function gate() {
  const entered = Promise.withResolvers<void>();
  const open = Promise.withResolvers<void>();
  return {
    entered: entered.promise,
    open: () => open.resolve(),
    async park() {
      entered.resolve();
      await open.promise;
    },
  };
}

/** Waits for a parked side, failing fast if `work` settles without parking. */
async function parked(input: { gate: Promise<void>; work: Promise<unknown> }) {
  const settled = input.work.then(
    (value) => {
      throw new Error(`Settled before parking: ${JSON.stringify(value)}`);
    },
    (error: unknown) => {
      throw new Error(`Failed before parking: ${String(error)}`);
    },
  );
  await Promise.race([input.gate, settled]);
}

/**
 * Resolves once a connection is queued behind a lock held by a parked
 * transaction (idle in transaction), so an unrelated lock wait cannot release
 * the race early.
 */
async function untilLockWait() {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await raceDb.execute(
      sql`SELECT count(*)::int AS waiting
        FROM pg_stat_activity waiter
        JOIN pg_stat_activity holder ON holder.pid = ANY(pg_blocking_pids(waiter.pid))
        WHERE waiter.datname = current_database()
          AND waiter.wait_event_type = 'Lock'
          AND holder.datname = current_database()
          AND holder.state = 'idle in transaction'`,
    );
    if ((rows[0] as { waiting: number }).waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No connection ever waited on a parked transaction');
}

async function churchRow(id: string) {
  const [row] = await testDb
    .select()
    .from(churchInvitation)
    .where(eq(churchInvitation.id, id));
  return row;
}

async function ministryRow(id: string) {
  const [row] = await testDb
    .select()
    .from(ministryInvitation)
    .where(eq(ministryInvitation.id, id));
  return row;
}

async function membershipMinistries(userId: UserId) {
  const rows = await testDb
    .select({ ministryId: ministryMembership.ministryId })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(eq(volunteer.userId, userId));
  return rows.map(({ ministryId }) => ministryId);
}

const manualBy = (actorId: string) => ({
  status: 'canceled',
  canceledById: actorId,
  cancelReason: 'manual',
});

interface ReviewedTokenInput {
  redemptionManager: DbRedemptionManager;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  now?: Date;
}

/** The review token the recipient would echo after reviewing the offer. */
async function reviewedToken({
  redemptionManager,
  ministryInvitationId,
  userId,
  now,
}: ReviewedTokenInput): Promise<string> {
  const status = await redemptionManager.getAuthenticatedInvitationStatus({
    ministryInvitationId,
    userId,
    now,
  });
  return status.kind === 'redeemable' ? status.reviewToken : 'never-reviewed';
}

describe('acceptance versus Ministry revoke', () => {
  it('refuses an acceptance whose reviewed sibling is revoked while it waits: no deadlock, nothing granted', async () => {
    const offer = await sharedOffer({ halves: 2 });
    const secondId = offer.secondId as MinistryInvitationId;
    const invitee = await signedInInvitee();
    const reviewed = await reviewedToken({
      redemptionManager,
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
    });
    // The revoke parks holding the Church row and its canceled target half.
    const targetCanceled = gate();
    const lockHalves = ministryInvitationRepository.lockPendingHalves.bind(
      ministryInvitationRepository,
    );
    vi.spyOn(
      ministryInvitationRepository,
      'lockPendingHalves',
    ).mockImplementationOnce(async (input) => {
      await targetCanceled.park();
      return lockHalves(input);
    });

    const revoking = invitationManager.revoke({
      churchId,
      ministryId: MinistryId.from(fixture.ministryTwoA),
      ministryInvitationId: secondId,
      callerId: adminId,
    });
    await parked({ gate: targetCanceled.entered, work: revoking });
    const accepting = redemptionManager.acceptExistingMember({
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
      sessionCookie: invitee.sessionCookie,
      idempotencyKey: crypto.randomUUID(),
      reviewToken: reviewed,
    });
    await untilLockWait();
    targetCanceled.open();

    await expect(revoking).resolves.toBeUndefined();
    await expect(accepting).resolves.toEqual({ kind: 'offer-changed' });
    expect(await ministryRow(offer.worshipId)).toMatchObject({
      status: 'pending',
    });
    expect(await ministryRow(secondId)).toMatchObject(manualBy(adminId));
    expect((await churchRow(offer.churchInvitationId))?.status).toBe('pending');
    expect(await membershipMinistries(invitee.userId)).toEqual([]);
  });
});

describe('acceptance versus a duplicate acceptance', () => {
  it('answers a duplicate submit that waited on the first as already accepted, granting once', async () => {
    const offer = await sharedOffer({ halves: 2 });
    const invitee = await signedInInvitee();
    const reviewed = await reviewedToken({
      redemptionManager,
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
    });
    // The first acceptance parks holding the Church row it has just accepted.
    const churchAccepted = gate();
    const recordAcceptance =
      redemptionRepository.recordChurchInvitationAcceptance.bind(
        redemptionRepository,
      );
    vi.spyOn(
      redemptionRepository,
      'recordChurchInvitationAcceptance',
    ).mockImplementationOnce(async (input) => {
      await recordAcceptance(input);
      await churchAccepted.park();
    });
    const submit = () =>
      redemptionManager.acceptExistingMember({
        ministryInvitationId: offer.worshipId,
        userId: invitee.userId,
        sessionCookie: invitee.sessionCookie,
        idempotencyKey: crypto.randomUUID(),
        reviewToken: reviewed,
      });

    const first = submit();
    await parked({ gate: churchAccepted.entered, work: first });
    const duplicate = submit();
    await untilLockWait();
    churchAccepted.open();

    await expect(first).resolves.toMatchObject({ kind: 'full-success' });
    await expect(duplicate).resolves.toEqual({
      kind: 'already-accepted',
      churchId,
    });
    expect((await membershipMinistries(invitee.userId)).sort()).toEqual(
      [fixture.ministryOneA, fixture.ministryTwoA].sort(),
    );
  });
});

describe('decline versus Ministry revoke', () => {
  it('never overwrites a Church revocation that commits while the decline waits', async () => {
    const offer = await sharedOffer({ halves: 1 });
    const invitee = await signedInInvitee();
    // The last-half revoke parks after closing the Church Invitation, uncommitted.
    const parentCanceled = gate();
    const cancelChurch =
      ministryInvitationRepository.cancelChurchInvitation.bind(
        ministryInvitationRepository,
      );
    vi.spyOn(
      ministryInvitationRepository,
      'cancelChurchInvitation',
    ).mockImplementationOnce(async (input) => {
      const canceled = await cancelChurch(input);
      await parentCanceled.park();
      return canceled;
    });

    const revoking = invitationManager.revoke({
      churchId,
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: offer.worshipId,
      callerId: adminId,
    });
    await parked({ gate: parentCanceled.entered, work: revoking });
    const declining = redemptionManager.declineInvitation({
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
      sessionCookie: invitee.sessionCookie,
    });
    await untilLockWait();
    parentCanceled.open();

    await expect(revoking).resolves.toBeUndefined();
    await expect(declining).resolves.toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await churchRow(offer.churchInvitationId)).toMatchObject(
      manualBy(adminId),
    );
    expect(await ministryRow(offer.worshipId)).toMatchObject(manualBy(adminId));
  });
});

describe('acceptance versus Church revoke', () => {
  it('refuses a Church revoke that waits on an acceptance, keeping the accepted offer and its grants', async () => {
    const offer = await sharedOffer({ halves: 1 });
    await invitationManager.mintAdmin({
      churchId,
      inviterId: adminId,
      email: INVITEE_EMAIL,
    });
    const invitee = await signedInInvitee();
    const reviewed = await reviewedToken({
      redemptionManager,
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
    });
    // Acceptance parks holding the Church row it has just accepted.
    const churchAccepted = gate();
    const recordAcceptance =
      redemptionRepository.recordChurchInvitationAcceptance.bind(
        redemptionRepository,
      );
    vi.spyOn(
      redemptionRepository,
      'recordChurchInvitationAcceptance',
    ).mockImplementationOnce(async (input) => {
      await recordAcceptance(input);
      await churchAccepted.park();
    });

    const accepting = redemptionManager.acceptExistingMember({
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
      sessionCookie: invitee.sessionCookie,
      idempotencyKey: crypto.randomUUID(),
      reviewToken: reviewed,
    });
    await parked({ gate: churchAccepted.entered, work: accepting });
    const revoking = invitationManager.revokeChurch({
      churchId,
      churchInvitationId: offer.churchInvitationId,
      callerId: adminId,
    });
    await untilLockWait();
    churchAccepted.open();

    await expect(revoking).rejects.toBeInstanceOf(InvitationNotPendingError);
    await expect(accepting).resolves.toMatchObject({ kind: 'full-success' });
    const untouched = {
      canceledAt: null,
      canceledById: null,
      cancelReason: null,
    };
    expect(await churchRow(offer.churchInvitationId)).toMatchObject({
      status: 'accepted',
      offeredAccessRole: 'admin',
      ...untouched,
    });
    expect(await ministryRow(offer.worshipId)).toMatchObject({
      status: 'accepted',
      ...untouched,
    });
    expect(await membershipMinistries(invitee.userId)).toEqual([
      fixture.ministryOneA,
    ]);
  });
});

describe('Church-only acceptance races', () => {
  const unitOfWork = new DrizzleUnitOfWork({ db: raceDb });

  /** A plain member Church Invitation: what a lone Church half leaves. */
  async function plainChurchOffer(
    churchAccessLevel: 'member' | 'admin',
  ): Promise<ChurchInvitationId> {
    const created = await unitOfWork.run((tx) =>
      ministryInvitationRepository.createChurchInvitation({
        churchId,
        email: INVITEE_EMAIL,
        inviterId: adminId,
        churchAccessLevel,
        tx,
      }),
    );
    return ChurchInvitationId.from(created.id);
  }

  async function churchReviewToken(input: {
    churchInvitationId: ChurchInvitationId;
    userId: UserId;
  }): Promise<string> {
    const status =
      await redemptionManager.getChurchInvitationReviewStatus(input);
    if (status.kind !== 'redeemable')
      throw new Error(`Not redeemable: ${status.kind}`);
    return status.reviewToken;
  }

  const acceptChurch = (input: {
    churchInvitationId: ChurchInvitationId;
    invitee: Invitee;
    reviewToken: string;
  }) =>
    redemptionManager.acceptChurchInvitation({
      churchInvitationId: input.churchInvitationId,
      userId: input.invitee.userId,
      sessionCookie: input.invitee.sessionCookie,
      idempotencyKey: crypto.randomUUID(),
      reviewToken: input.reviewToken,
    });

  async function rolesOf(userId: UserId) {
    const rows = await testDb
      .select({ role: storedChurchRole })
      .from(member)
      .where(
        and(eq(member.userId, userId), eq(member.organizationId, churchId)),
      );
    return rows.map(({ role }) => role);
  }

  /** Parks the acceptance holding the Church row it has just accepted. */
  function parkAcceptanceAfterRecording() {
    const churchAccepted = gate();
    const recordAcceptance =
      redemptionRepository.recordChurchInvitationAcceptance.bind(
        redemptionRepository,
      );
    vi.spyOn(
      redemptionRepository,
      'recordChurchInvitationAcceptance',
    ).mockImplementationOnce(async (input) => {
      await recordAcceptance(input);
      await churchAccepted.park();
    });
    return churchAccepted;
  }

  // Only an admin offer can be revoked, so the revoke races use one.
  async function setup(churchAccessLevel: 'member' | 'admin' = 'member') {
    const churchInvitationId = await plainChurchOffer(churchAccessLevel);
    const invitee = await signedInInvitee();
    const reviewToken = await churchReviewToken({
      churchInvitationId,
      userId: invitee.userId,
    });
    return { churchInvitationId, invitee, reviewToken };
  }

  it('refuses a member → admin raise that waits on an acceptance: the person stays a member', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup();
    const accepted = parkAcceptanceAfterRecording();

    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await parked({ gate: accepted.entered, work: accepting });
    const raising = invitationManager.mintAdmin({
      churchId,
      inviterId: adminId,
      email: INVITEE_EMAIL,
    });
    await untilLockWait();
    accepted.open();

    await expect(accepting).resolves.toMatchObject({ kind: 'full-success' });
    await expect(raising).rejects.toBeInstanceOf(
      InviteeAlreadyChurchMemberError,
    );
    expect(await rolesOf(invitee.userId)).toEqual(['member']);
    expect((await churchRow(churchInvitationId))?.offeredAccessRole).toBeNull();
  });

  it('answers offer-changed to an acceptance that waited on a winning raise, granting nothing', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup();
    const raised = gate();
    const upgrade =
      ministryInvitationRepository.upgradeChurchInvitationToAdmin.bind(
        ministryInvitationRepository,
      );
    vi.spyOn(
      ministryInvitationRepository,
      'upgradeChurchInvitationToAdmin',
    ).mockImplementationOnce(async (input) => {
      await upgrade(input);
      await raised.park();
    });

    const raising = invitationManager.mintAdmin({
      churchId,
      inviterId: adminId,
      email: INVITEE_EMAIL,
    });
    await parked({ gate: raised.entered, work: raising });
    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await untilLockWait();
    raised.open();

    await expect(raising).resolves.toMatchObject({ outcome: 'upgraded' });
    await expect(accepting).resolves.toEqual({ kind: 'offer-changed' });
    expect(await rolesOf(invitee.userId)).toEqual([]);
    expect(await churchRow(churchInvitationId)).toMatchObject({
      status: 'pending',
      offeredAccessRole: 'admin',
    });
  });

  it('lets an acceptance win over a pair that waits: a member, whom ADR-0019 has added rather than invited', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup();
    const accepted = parkAcceptanceAfterRecording();

    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await parked({ gate: accepted.entered, work: accepting });
    const pairing = invitationManager.mint({
      churchId,
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: adminId,
      email: INVITEE_EMAIL,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    await untilLockWait();
    accepted.open();

    await expect(accepting).resolves.toMatchObject({ kind: 'full-success' });
    await expect(pairing).rejects.toBeInstanceOf(AddChurchMemberInsteadError);
    expect(await rolesOf(invitee.userId)).toEqual(['member']);
    expect(
      await testDb
        .select({ id: ministryInvitation.id })
        .from(ministryInvitation)
        .where(eq(ministryInvitation.churchId, churchId)),
    ).toEqual([]);
    const messages = await testDb.select().from(outboxMessage);
    expect(
      messages.filter((row) => JSON.stringify(row).includes(INVITEE_EMAIL)),
    ).toEqual([]);
    expect(await membershipMinistries(invitee.userId)).toEqual([]);
  });

  it('answers offer-changed to an acceptance that waited on a winning pair, granting nothing', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup();
    const created = gate();
    const create = ministryInvitationRepository.create.bind(
      ministryInvitationRepository,
    );
    vi.spyOn(ministryInvitationRepository, 'create').mockImplementationOnce(
      async (input) => {
        const half = await create(input);
        await created.park();
        return half;
      },
    );

    const pairing = invitationManager.mint({
      churchId,
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: adminId,
      email: INVITEE_EMAIL,
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    await parked({ gate: created.entered, work: pairing });
    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await untilLockWait();
    created.open();

    const half = await pairing;
    await expect(accepting).resolves.toEqual({ kind: 'offer-changed' });
    expect(await rolesOf(invitee.userId)).toEqual([]);
    expect(await ministryRow(half.id)).toMatchObject({ status: 'pending' });
    expect((await churchRow(churchInvitationId))?.status).toBe('pending');
  });

  it('answers a duplicate accept with the same token as already accepted, granting once', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup();
    const accepted = parkAcceptanceAfterRecording();

    const first = acceptChurch({ churchInvitationId, invitee, reviewToken });
    await parked({ gate: accepted.entered, work: first });
    const duplicate = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await untilLockWait();
    accepted.open();

    await expect(first).resolves.toMatchObject({ kind: 'full-success' });
    await expect(duplicate).resolves.toEqual({
      kind: 'already-accepted',
      churchId,
    });
    expect(await rolesOf(invitee.userId)).toEqual(['member']);
  });

  it('refuses a revoke that waits on an acceptance, keeping the accepted offer', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup('admin');
    const accepted = parkAcceptanceAfterRecording();

    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await parked({ gate: accepted.entered, work: accepting });
    const revoking = invitationManager.revokeChurch({
      churchId,
      churchInvitationId,
      callerId: adminId,
    });
    await untilLockWait();
    accepted.open();

    await expect(revoking).rejects.toBeInstanceOf(InvitationNotPendingError);
    await expect(accepting).resolves.toMatchObject({ kind: 'full-success' });
    expect(await churchRow(churchInvitationId)).toMatchObject({
      status: 'accepted',
      canceledAt: null,
    });
    expect(await rolesOf(invitee.userId)).toEqual(['admin']);
  });

  it('answers unavailable to an acceptance that waited on a winning revoke, granting nothing', async () => {
    const { churchInvitationId, invitee, reviewToken } = await setup('admin');
    const canceled = gate();
    const cancelChurch =
      ministryInvitationRepository.cancelChurchInvitation.bind(
        ministryInvitationRepository,
      );
    vi.spyOn(
      ministryInvitationRepository,
      'cancelChurchInvitation',
    ).mockImplementationOnce(async (input) => {
      const result = await cancelChurch(input);
      await canceled.park();
      return result;
    });

    const revoking = invitationManager.revokeChurch({
      churchId,
      churchInvitationId,
      callerId: adminId,
    });
    await parked({ gate: canceled.entered, work: revoking });
    const accepting = acceptChurch({
      churchInvitationId,
      invitee,
      reviewToken,
    });
    await untilLockWait();
    canceled.open();

    await expect(revoking).resolves.toBe(true);
    await expect(accepting).resolves.toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });
    expect(await churchRow(churchInvitationId)).toMatchObject(
      manualBy(adminId),
    );
    expect(await rolesOf(invitee.userId)).toEqual([]);
  });
});

describe('acceptance versus a direct add into the same Ministry', () => {
  it('waits for the add and leaves the person one active membership', async () => {
    const userId = UserId.from(fixture.leaderOfMinistryTwoA);
    const ministryId = MinistryId.from(fixture.ministryOneA);
    const offer = await buildMinistryInvitation({
      db: testDb,
      churchId,
      ministryId,
      inviteeUserId: userId,
      inviterId: adminId,
      expiresAt: new Date(Date.now() + 60 * 60_000),
      ministryAccessLevel: 'leader',
    });
    const [church] = await testDb
      .select({ memberId: member.id })
      .from(member)
      .where(
        and(eq(member.userId, userId), eq(member.organizationId, churchId)),
      )
      .limit(1);
    const memberships = new DrizzleMinistryMembershipRepository({ db: raceDb });
    const unitOfWork = new DrizzleUnitOfWork({ db: raceDb });
    let accepting: Promise<unknown> | undefined;

    await unitOfWork.run(async (tx) => {
      const target = await memberships.lockAddTarget({
        churchId,
        memberId: church?.memberId ?? '',
        ministryId,
        tx,
      });
      if (!target) throw new Error('Nobody to add');
      await memberships.addMembership({
        churchId,
        actorId: adminId,
        target,
        accessLevel: 'volunteer',
        roleIds: [],
        undo: {
          undoKey: UndoKey.from(crypto.randomUUID()),
          endsAt: fromDate({ date: new Date() }),
        },
        tx,
      });
      accepting = redemptionManager.acceptPendingMinistryInvitation({
        churchId,
        ministryInvitationId: MinistryInvitationId.from(offer.id),
        userId,
        acceptedAt: new Date(),
      });
      await Promise.race([untilLockWait(), accepting]);
    });
    await accepting;

    const held = await membershipMinistries(userId);
    expect(held.filter((id) => id === ministryId)).toHaveLength(1);
  });
});

describe('signed-in decline of a multi-Ministry offer', () => {
  it('rejects the Church Invitation and every Ministry half, like the public decline', async () => {
    const offer = await sharedOffer({ halves: 2 });
    const invitee = await signedInInvitee();

    await expect(
      redemptionManager.declineInvitation({
        ministryInvitationId: offer.worshipId,
        userId: invitee.userId,
        sessionCookie: invitee.sessionCookie,
      }),
    ).resolves.toEqual({ kind: 'declined' });

    expect(await churchRow(offer.churchInvitationId)).toMatchObject({
      status: 'rejected',
    });
    expect(await ministryRow(offer.worshipId)).toMatchObject({
      status: 'rejected',
    });
    expect(await ministryRow(offer.secondId as string)).toMatchObject({
      status: 'rejected',
    });
  });

  it('never grants a Ministry half to someone who is not a Church member', async () => {
    const offer = await sharedOffer({ halves: 1 });
    const invitee = await signedInInvitee();

    await expect(
      redemptionManager.acceptPendingMinistryInvitation({
        churchId,
        ministryInvitationId: offer.worshipId,
        userId: invitee.userId,
        acceptedAt: new Date(),
      }),
    ).rejects.toBeInstanceOf(MinistryGrantWithoutChurchMembershipError);

    expect(await ministryRow(offer.worshipId)).toMatchObject({
      status: 'pending',
    });
    expect(await membershipMinistries(invitee.userId)).toEqual([]);
  });
});

describe('acceptance versus an Event change', () => {
  it('waits for the change of an Event both Ministries serve, instead of a deadlock', async () => {
    const offer = await sharedOffer({ halves: 2 });
    const invitee = await signedInInvitee();
    const reviewToken = await reviewedToken({
      redemptionManager,
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
    });
    const sunday = parseCalendarDay({ value: '2099-10-18' });
    const cycle = await buildCycle({
      db: testDb,
      churchId,
      name: 'Outubro',
      startDate: sunday,
      endDate: parseCalendarDay({ value: '2099-10-31' }),
      state: 'open',
    });
    const start = parseInstant({ value: '2099-10-18T12:00:00Z' });
    const end = parseInstant({ value: '2099-10-18T14:00:00Z' });
    const event = await buildEvent({
      db: testDb,
      churchId,
      cycleId: cycle.id,
      title: 'Culto',
      start,
      end,
      status: 'scheduled',
    });
    const block = await buildEventTimeBlock({
      db: testDb,
      churchId,
      eventId: event.id,
      label: 'Celebração',
      start,
      end,
    });
    // The acceptance locks Ministry by Ministry, the cancellation row by row
    // in Participation id order: opposite here on purpose.
    const ministryIds = [fixture.ministryOneA, fixture.ministryTwoA].sort();
    await buildMinistryParticipations({
      db: testDb,
      churchId,
      participations: ministryIds.map((ministryId, index) => ({
        id: `${index === 0 ? 'ffffffff' : '00000000'}-0000-4000-8000-000000000000`,
        ministryId,
        eventId: event.id,
        state: 'preparing',
        eventTimeBlockIds: [block.id],
      })),
    });
    const firstLocked = watchCall({
      prototype: DrizzleMinistryParticipationRepository.prototype,
      method: 'lockMinistrySchedules',
      label: 'locked',
      events: [],
      hold: 'after',
    });

    const accepting = redemptionManager.acceptExistingMember({
      ministryInvitationId: offer.worshipId,
      userId: invitee.userId,
      sessionCookie: invitee.sessionCookie,
      idempotencyKey: crypto.randomUUID(),
      reviewToken,
    });
    await parked({ gate: firstLocked.reached, work: accepting });
    const cancelling = planningEventManager.confirmCancellation({
      modulesOn: ['scheduling'],
      churchId,
      cycleId: CycleId.from(cycle.id),
      eventId: EventId.from(event.id),
      scope: { kind: 'event' },
      actingUserId: adminId,
    });
    await untilLockWait();
    firstLocked.release();
    const settled = await Promise.allSettled([accepting, cancelling]);

    expect(
      settled.map((side) =>
        side.status === 'rejected' ? String(side.reason.cause) : 'done',
      ),
    ).toEqual(['done', 'done']);
    expect((await membershipMinistries(invitee.userId)).sort()).toEqual(
      ministryIds,
    );
  });
});
