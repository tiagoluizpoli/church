import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appConfig } from '@church/app-config';
import {
  account,
  availabilityCheck,
  church,
  invitation as churchInvitation,
  member,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  ministryParticipation,
  outboxMessage,
  role,
  session,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { env } from '@church/env/server';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { hashPassword, makeSignature } from 'better-auth/crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import { auth, createServerAuth } from '@/main/di/server-auth';
import { createFastify } from '@/main/fastify/setup';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { DbVolunteerTransferManager } from '@/modules/core/application/db-volunteer-transfer-manager';
import { InvitationVerificationCodeManager } from '@/modules/core/application/invitation-verification-code-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleInvitationVerificationCodeRepository } from '@/modules/core/infrastructure/repositories/drizzle-invitation-verification-code.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleSecurityLogRepository } from '@/modules/core/infrastructure/repositories/drizzle-security-log.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { BetterAuthRedemptionIdentityGateway } from '@/modules/core/infrastructure/services/better-auth-redemption-identity-gateway';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import {
  buildMinistry,
  buildMinistryInvitation,
  buildRole,
} from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import { buildVolunteer } from '@/seeds/builders/volunteer';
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
import { RedemptionControllers } from '@/tests/test-support/redemption-controllers';
import { createSchedulingManagers } from '@/tests/test-support/scheduling-schedule.helpers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import { storeMemberInvitation } from '@/tests/test-support/stored-member-invitation';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

const ROLLOUT_REVOCATION = readFileSync(
  fileURLToPath(
    new URL(
      '../../../../packages/db/src/migrations/0080_revoke-unpaired-ministry-invitations.sql',
      import.meta.url,
    ),
  ),
  'utf8',
);

const verificationCodeRepository =
  new DrizzleInvitationVerificationCodeRepository({
    db: testDb,
    config: appConfig,
  });
const volunteerRepository = new DrizzleVolunteerRepository({ db: testDb });
const redemptionRepository = new DrizzleRedemptionRepository({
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

let app: FastifyTypedInstance;
let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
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
  const identityGateway = new BetterAuthRedemptionIdentityGateway({
    auth,
    createTransactionAuth: createServerAuth,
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
    failureLog: { record: () => {} },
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
    config: appConfig,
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
});

afterEach(async () => {
  await app.close();
});

interface CreateSessionCookieInput {
  userId: string;
}

/**
 * A real, correctly-signed Better Auth session cookie for `auth.api.getSession`
 * to accept — the new routes call it directly, so a raw unsigned token (as
 * `redemption.http.test.ts`'s fake identity gateway uses) will not do.
 */
async function createSessionCookie({
  userId,
}: CreateSessionCookieInput): Promise<string> {
  const token = crypto.randomUUID();
  await testDb.insert(session).values({
    id: crypto.randomUUID(),
    token,
    userId,
    expiresAt: new Date(Date.now() + 60 * 60_000),
  });
  const signature = await makeSignature(token, env.BETTER_AUTH_SECRET);
  return `better-auth.session_token=${token}.${signature}`;
}

async function activeChurchOf(cookie: string): Promise<string | null> {
  const token = cookie.split('=')[1]?.split('.')[0] ?? '';
  const [row] = await testDb
    .select({ activeChurchId: session.activeOrganizationId })
    .from(session)
    .where(eq(session.token, token));
  return row?.activeChurchId ?? null;
}

/** A Ministry Invitation stored for an existing Church Member before rollout, then revoked by migration 0080. */
async function revokedAtRolloutInvitation() {
  const invitation = await storeMemberInvitation({
    db: testDb,
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email: `${fixture.existingChurchMemberA}@fixture.test`,
    ministryAccessLevel: 'volunteer',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
  await testDb.execute(sql.raw(ROLLOUT_REVOCATION));
  return invitation;
}

async function ministryNameOf(id: string): Promise<string> {
  const [row] = await testDb
    .select({ name: ministry.name })
    .from(ministry)
    .where(eq(ministry.id, id));
  return row?.name ?? '';
}

async function roleNameOf(id: string): Promise<string> {
  const [row] = await testDb
    .select({ name: role.name })
    .from(role)
    .where(eq(role.id, id));
  return row?.name ?? '';
}

/**
 * adminB (a User of Church B, no Church A membership) is offered Church A as
 * ChurchAdmin, Worship as a Volunteer with one Role and Kids as a leader with
 * no Roles — one Church Invitation with two Ministry halves.
 */
async function mintAdminBundleForAdminB() {
  const email = `${fixture.adminB}@fixture.test`;
  const worship = await invitationManager.mint({
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryOneA),
    inviterId: UserId.from(fixture.adminA),
    email,
    ministryAccessLevel: 'volunteer',
    roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
  });
  const kids = await invitationManager.mint({
    churchId: ChurchId.from(fixture.churchA.id),
    ministryId: MinistryId.from(fixture.ministryTwoA),
    inviterId: UserId.from(fixture.adminA),
    email,
    ministryAccessLevel: 'leader',
    roleIds: [],
  });
  await invitationManager.mintAdmin({
    churchId: ChurchId.from(fixture.churchA.id),
    inviterId: UserId.from(fixture.adminA),
    email,
  });
  return {
    email,
    churchInvitationId: worship.churchInvitationId as string,
    worshipId: worship.id,
    kidsId: kids.id,
  };
}

interface StaleBundle {
  kidsId: string | undefined;
}

interface ReviewedAcceptanceInput {
  invitationId: string;
  cookie: string | undefined;
}

/** Reviews the offer as the caller (GET status), then echoes its review token on accept. */
async function reviewedAcceptance({
  invitationId,
  cookie,
}: ReviewedAcceptanceInput) {
  const status = await app.inject({
    method: 'GET',
    url: `/api/v1/redemption/ministry/${invitationId}`,
    headers: cookie ? { cookie } : {},
  });
  const reviewed = status.statusCode === 200 ? status.json() : {};
  return {
    idempotencyKey: crypto.randomUUID(),
    reviewToken: reviewed.reviewToken ?? 'never-reviewed',
  };
}

describe('Existing-member Ministry Invitation HTTP boundary', () => {
  describe('GET /redemption/ministry/:invitationId', () => {
    it('shows its member an invitation revoked at rollout as no longer available', async () => {
      const invitation = await revokedAtRolloutInvitation();
      const cookie = await createSessionCookie({
        userId: fixture.existingChurchMemberA,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${invitation.id}`,
        headers: { cookie },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ kind: 'unavailable' });
    });

    it('discloses the whole Church offer from any of its halves: the new Church Access Level and every Ministry grant', async () => {
      const bundle = await mintAdminBundleForAdminB();
      const cookie = await createSessionCookie({ userId: fixture.adminB });

      const fromWorship = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${bundle.worshipId}`,
        headers: { cookie },
      });
      const fromKids = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${bundle.kidsId}`,
        headers: { cookie },
      });

      const disclosed = fromWorship.json();
      expect(disclosed).toMatchObject({
        kind: 'redeemable',
        invitationKind: 'chained',
        churchName: fixture.churchA.name,
        churchAccessLevel: 'admin',
        ministries: [
          {
            invitationId: bundle.worshipId,
            ministryName: await ministryNameOf(fixture.ministryOneA),
            ministryAccessLevel: 'volunteer',
            roleNames: [await roleNameOf(fixture.roleInMinistryOneA)],
            inviterName: 'Fixture Admin A',
            expiresAt: expect.any(String),
          },
          {
            invitationId: bundle.kidsId,
            ministryName: await ministryNameOf(fixture.ministryTwoA),
            ministryAccessLevel: 'leader',
            roleNames: [],
            inviterName: 'Fixture Admin A',
            expiresAt: expect.any(String),
          },
        ],
      });
      expect(fromKids.json().ministries).toEqual(disclosed.ministries);
      expect(fromKids.json().reviewToken).toBe(disclosed.reviewToken);
    });

    it('shows its recipient what an accepted invitation granted: when, who invited, the Ministry, level and Roles', async () => {
      const ACCEPTED_AT = '2026-03-04T15:30:00.000Z';
      await testDb
        .update(church)
        .set({ timezone: 'America/Sao_Paulo' })
        .where(eq(church.id, fixture.churchA.id));
      const invitation = await invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.adminB}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      });
      const cookie = await createSessionCookie({ userId: fixture.adminB });
      const payload = await reviewedAcceptance({
        invitationId: invitation.id,
        cookie,
      });
      setTestClock({ instant: parseInstant({ value: ACCEPTED_AT }) });
      try {
        await app.inject({
          method: 'POST',
          url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
          headers: { cookie },
          payload,
        });
      } finally {
        resetClock();
      }

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${invitation.id}`,
        headers: { cookie },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        kind: 'already-accepted',
        churchId: fixture.churchA.id,
        acceptedAt: ACCEPTED_AT,
        churchTimeZone: 'America/Sao_Paulo',
        inviterName: 'Fixture Admin A',
        ministryName: await ministryNameOf(fixture.ministryOneA),
        ministryAccessLevel: 'volunteer',
        roleNames: [await roleNameOf(fixture.roleInMinistryOneA)],
      });
    });

    it('answers a wrong account on an accepted invitation with identity-mismatch only', async () => {
      const invitation = await invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryTwoA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.adminB}@fixture.test`,
        ministryAccessLevel: 'leader',
        roleIds: [],
      });
      const recipient = await createSessionCookie({ userId: fixture.adminB });
      await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
        headers: { cookie: recipient },
        payload: await reviewedAcceptance({
          invitationId: invitation.id,
          cookie: recipient,
        }),
      });
      const other = await createSessionCookie({
        userId: fixture.existingChurchMemberA,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${invitation.id}`,
        headers: { cookie: other },
      });

      expect(Object.keys(response.json()).sort()).toEqual([
        'kind',
        'maskedEmail',
      ]);
      expect(response.json().kind).toBe('identity-mismatch');
    });

    it('answers unavailable, not identity-mismatch, for a dead invitation opened by another login', async () => {
      const invitation = await invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryTwoA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.adminB}@fixture.test`,
        ministryAccessLevel: 'leader',
        roleIds: [],
      });
      await testDb
        .update(ministryInvitation)
        .set({ status: 'canceled' })
        .where(eq(ministryInvitation.id, invitation.id));
      const other = await createSessionCookie({
        userId: fixture.existingChurchMemberA,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/ministry/${invitation.id}`,
        headers: { cookie: other },
      });

      expect(response.json()).toEqual({ kind: 'unavailable' });
    });
  });

  describe('POST /redemption/ministry/:invitationId/accept', () => {
    it('lets a signed-in User from another Church accept a Church offer with two Ministry halves through one Volunteer profile', async () => {
      // adminB has an account and a Church B membership, but no membership in A.
      const email = `${fixture.adminB}@fixture.test`;
      const mintHalf = (input: {
        ministryId: string;
        ministryAccessLevel: 'volunteer' | 'leader';
        roleIds: string[];
      }) =>
        invitationManager.mint({
          churchId: ChurchId.from(fixture.churchA.id),
          ministryId: MinistryId.from(input.ministryId),
          inviterId: UserId.from(fixture.adminA),
          email,
          ministryAccessLevel: input.ministryAccessLevel,
          roleIds: input.roleIds.map((id) => RoleId.from(id)),
        });
      const first = await mintHalf({
        ministryId: fixture.ministryOneA,
        ministryAccessLevel: 'volunteer',
        roleIds: [fixture.roleInMinistryOneA],
      });
      await mintHalf({
        ministryId: fixture.ministryTwoA,
        ministryAccessLevel: 'leader',
        roleIds: [],
      });
      const cookie = await createSessionCookie({ userId: fixture.adminB });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${first.id}/accept`,
        headers: { cookie },
        payload: await reviewedAcceptance({
          invitationId: first.id,
          cookie: cookie,
        }),
      });

      expect(response.json()).toMatchObject({
        kind: 'full-success',
        churchId: fixture.churchA.id,
      });
      expect(await activeChurchOf(cookie)).toBe(fixture.churchA.id);
      expect(
        await testDb
          .select({ role: storedChurchRole })
          .from(member)
          .where(
            and(
              eq(member.userId, fixture.adminB),
              eq(member.organizationId, fixture.churchA.id),
            ),
          ),
      ).toEqual([{ role: 'member' }]);
      const profiles = await testDb
        .select({ id: volunteer.id })
        .from(volunteer)
        .where(
          and(
            eq(volunteer.userId, fixture.adminB),
            eq(volunteer.churchId, fixture.churchA.id),
          ),
        );
      expect(profiles).toHaveLength(1);
      const grants = await testDb
        .select({
          volunteerId: ministryMembership.volunteerId,
          ministryId: ministryMembership.ministryId,
          ministryAccessLevel: storedMinistryLevel,
        })
        .from(ministryMembership)
        .where(eq(ministryMembership.volunteerId, profiles[0]?.id ?? ''));
      expect(grants).toHaveLength(2);
      expect(grants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ministryId: fixture.ministryOneA,
            ministryAccessLevel: 'volunteer',
          }),
          expect.objectContaining({
            ministryId: fixture.ministryTwoA,
            ministryAccessLevel: 'leader',
          }),
        ]),
      );
    });

    it('sets the Active Church when only the Church half commits for a User with a Volunteer profile elsewhere', async () => {
      await buildVolunteer({
        db: testDb,
        churchId: fixture.churchB.id,
        userId: fixture.adminB,
      });
      const invitation = await invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.adminB}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      });
      const cookie = await createSessionCookie({ userId: fixture.adminB });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
        headers: { cookie },
        payload: await reviewedAcceptance({
          invitationId: invitation.id,
          cookie,
        }),
      });

      expect(response.json()).toMatchObject({
        kind: 'church-only',
        destinationChurchId: fixture.churchA.id,
      });
      expect(await activeChurchOf(cookie)).toBe(fixture.churchA.id);
    });
  });

  describe('reviewed bundle consistency', () => {
    async function churchAAccessOf(userId: string) {
      return testDb
        .select({ role: storedChurchRole })
        .from(member)
        .where(
          and(
            eq(member.userId, userId),
            eq(member.organizationId, fixture.churchA.id),
          ),
        );
    }

    async function grantedMinistriesOf(userId: string) {
      const rows = await testDb
        .select({
          ministryId: ministryMembership.ministryId,
          ministryAccessLevel: storedMinistryLevel,
        })
        .from(ministryMembership)
        .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
        .where(
          and(
            eq(volunteer.userId, userId),
            eq(volunteer.churchId, fixture.churchA.id),
          ),
        )
        .orderBy(ministryMembership.ministryId);
      return rows;
    }

    async function invitationStatusOf(id: string) {
      const [row] = await testDb
        .select({ status: ministryInvitation.status })
        .from(ministryInvitation)
        .where(eq(ministryInvitation.id, id));
      return row?.status;
    }

    it('one acceptance grants exactly the reviewed bundle: the Church Access Level and every Ministry', async () => {
      const bundle = await mintAdminBundleForAdminB();
      const cookie = await createSessionCookie({ userId: fixture.adminB });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${bundle.kidsId}/accept`,
        headers: { cookie },
        payload: await reviewedAcceptance({
          invitationId: bundle.kidsId,
          cookie,
        }),
      });

      expect(response.json()).toMatchObject({ kind: 'full-success' });
      expect(await churchAAccessOf(fixture.adminB)).toEqual([
        { role: 'admin' },
      ]);
      expect(await grantedMinistriesOf(fixture.adminB)).toEqual(
        [
          {
            ministryId: fixture.ministryOneA,
            ministryAccessLevel: 'volunteer',
          },
          { ministryId: fixture.ministryTwoA, ministryAccessLevel: 'leader' },
        ].sort((left, right) =>
          left.ministryId.localeCompare(right.ministryId),
        ),
      );
    });

    it('reads a half whose sender deleted their account unnamed, and one acceptance still grants the whole bundle', async () => {
      const bundle = await mintAdminBundleForAdminB();
      const cookie = await createSessionCookie({ userId: fixture.adminB });
      const statusOf = async (id: string) =>
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/redemption/ministry/${id}`,
            headers: { cookie },
          })
        ).json();
      const before = await statusOf(bundle.kidsId);

      await testDb
        .update(ministryInvitation)
        .set({ inviterId: null })
        .where(eq(ministryInvitation.id, bundle.worshipId));
      const reviewed = await statusOf(bundle.kidsId);
      const fromWorship = await statusOf(bundle.worshipId);

      expect(before.ministries).toHaveLength(2);
      expect(reviewed).toEqual({
        ...before,
        ministries: before.ministries.map((half: { invitationId: string }) =>
          half.invitationId === bundle.worshipId
            ? { ...half, inviterName: null }
            : half,
        ),
      });
      expect(fromWorship).toMatchObject({
        kind: 'redeemable',
        ministries: reviewed.ministries,
        reviewToken: reviewed.reviewToken,
      });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${bundle.worshipId}/accept`,
        headers: { cookie },
        payload: {
          idempotencyKey: crypto.randomUUID(),
          reviewToken: reviewed.reviewToken,
        },
      });

      expect(response.json()).toMatchObject({ kind: 'full-success' });
      expect(await churchAAccessOf(fixture.adminB)).toEqual([
        { role: 'admin' },
      ]);
      expect(await grantedMinistriesOf(fixture.adminB)).toHaveLength(2);
    });

    const staleChanges = [
      {
        change: 'a Ministry invitation is added',
        apply: async () => {
          await invitationManager.mint({
            churchId: ChurchId.from(fixture.churchA.id),
            ministryId: MinistryId.from(fixture.ministryTwoA),
            inviterId: UserId.from(fixture.adminA),
            email: `${fixture.adminB}@fixture.test`,
            ministryAccessLevel: 'leader',
            roleIds: [],
          });
        },
        reviewedHalves: 1,
      },
      {
        change: 'a Ministry invitation is revoked',
        apply: async (bundle: StaleBundle) => {
          await invitationManager.revoke({
            churchId: ChurchId.from(fixture.churchA.id),
            ministryId: MinistryId.from(fixture.ministryTwoA),
            ministryInvitationId: bundle.kidsId as never,
            callerId: UserId.from(fixture.adminA),
          });
        },
        reviewedHalves: 2,
      },
      {
        change: 'a Ministry invitation expires',
        apply: async (bundle: StaleBundle) => {
          await testDb
            .update(ministryInvitation)
            .set({ expiresAt: new Date(Date.now() - 60_000) })
            .where(eq(ministryInvitation.id, bundle.kidsId as string));
        },
        reviewedHalves: 2,
      },
      {
        change: 'the Church Access Level changes',
        apply: async () => {
          await invitationManager.mintAdmin({
            churchId: ChurchId.from(fixture.churchA.id),
            inviterId: UserId.from(fixture.adminA),
            email: `${fixture.adminB}@fixture.test`,
          });
        },
        reviewedHalves: 2,
      },
    ];

    it.each(
      staleChanges,
    )('refuses a stale review without any grant when $change, then accepts the refreshed offer', async ({
      apply,
      reviewedHalves,
    }) => {
      const email = `${fixture.adminB}@fixture.test`;
      const worship = await invitationManager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      });
      const kids =
        reviewedHalves === 2
          ? await invitationManager.mint({
              churchId: ChurchId.from(fixture.churchA.id),
              ministryId: MinistryId.from(fixture.ministryTwoA),
              inviterId: UserId.from(fixture.adminA),
              email,
              ministryAccessLevel: 'leader',
              roleIds: [],
            })
          : undefined;
      const cookie = await createSessionCookie({ userId: fixture.adminB });
      const stalePayload = await reviewedAcceptance({
        invitationId: worship.id,
        cookie,
      });

      await apply({ kidsId: kids?.id });
      const stale = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${worship.id}/accept`,
        headers: { cookie },
        payload: stalePayload,
      });

      expect(stale.json()).toEqual({ kind: 'offer-changed' });
      expect(await churchAAccessOf(fixture.adminB)).toEqual([]);
      expect(await grantedMinistriesOf(fixture.adminB)).toEqual([]);
      expect(await invitationStatusOf(worship.id)).toBe('pending');

      const fresh = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${worship.id}/accept`,
        headers: { cookie },
        payload: await reviewedAcceptance({
          invitationId: worship.id,
          cookie,
        }),
      });
      expect(fresh.json()).toMatchObject({ kind: 'full-success' });
      expect(await invitationStatusOf(worship.id)).toBe('accepted');
    });
  });

  describe('Volunteer Transfer routes', () => {
    async function mintTransferInvitation() {
      const [invitation] = await testDb
        .insert(ministryInvitation)
        .values({
          churchId: fixture.churchA.id,
          ministryId: fixture.ministryOneA,
          inviteeUserId: fixture.dualMemberAB,
          ministryAccessLevel: 'volunteer',
          inviterId: fixture.adminA,
          expiresAt: new Date(Date.now() + 60 * 60_000),
        })
        .returning({ id: ministryInvitation.id });
      return invitation?.id ?? '';
    }

    it('GET /redemption/transfer/:invitationId/preview returns 401 without a session', async () => {
      const invitationId = await mintTransferInvitation();

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/transfer/${invitationId}/preview`,
      });

      expect(response.statusCode).toBe(401);
    });

    it('GET /redemption/transfer/:invitationId/preview names both Churches and lists the real memberships', async () => {
      const invitationId = await mintTransferInvitation();
      const cookie = await createSessionCookie({
        userId: fixture.dualMemberAB,
      });

      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/redemption/transfer/${invitationId}/preview`,
        headers: { cookie },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        kind: 'reviewable',
        sourceChurchName: fixture.churchB.name,
        sourceChurchTimezone: expect.any(String),
        destinationChurchName: fixture.churchA.name,
        endedMemberships: [{ ministryName: expect.any(String) }],
      });
    });

    it('POST /redemption/transfer/:invitationId/confirm rejects a wrong password, issuing no session cookie', async () => {
      const invitationId = await mintTransferInvitation();
      const cookie = await createSessionCookie({
        userId: fixture.dualMemberAB,
      });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/transfer/${invitationId}/confirm`,
        headers: { cookie },
        payload: {
          destinationChurchName: fixture.churchA.name,
          password: 'not-the-real-password',
          idempotencyKey: crypto.randomUUID(),
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ kind: 'password-mismatch' });
      expect(response.headers['set-cookie']).toBeUndefined();
      // Nothing changed: the source profile is still active.
      const [profile] = await testDb
        .select({ leftAt: volunteer.leftAt })
        .from(volunteer)
        .where(eq(volunteer.id, fixture.dualMemberABVolunteerInB));
      expect(profile?.leftAt).toBeNull();
    });

    it('POST /redemption/transfer/:invitationId/confirm rejects a wrong destination name', async () => {
      const invitationId = await mintTransferInvitation();
      const cookie = await createSessionCookie({
        userId: fixture.dualMemberAB,
      });

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/transfer/${invitationId}/confirm`,
        headers: { cookie },
        payload: {
          destinationChurchName: 'Some Other Church',
          password: 'not-the-real-password',
          idempotencyKey: crypto.randomUUID(),
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ kind: 'name-mismatch' });
    });

    it('on a correct password, completes the transfer and leaves no lingering session behind (spec §8.7: issues no new session)', async () => {
      const invitationId = await mintTransferInvitation();
      const cookie = await createSessionCookie({
        userId: fixture.dualMemberAB,
      });
      await testDb.insert(account).values({
        id: crypto.randomUUID(),
        accountId: fixture.dualMemberAB,
        providerId: 'credential',
        userId: fixture.dualMemberAB,
        password: await hashPassword('correct horse battery staple'),
      });
      const sessionsBefore = await testDb
        .select()
        .from(session)
        .where(eq(session.userId, fixture.dualMemberAB));

      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/redemption/transfer/${invitationId}/confirm`,
        headers: { cookie },
        payload: {
          destinationChurchName: fixture.churchA.name,
          password: 'correct horse battery staple',
          idempotencyKey: crypto.randomUUID(),
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ kind: 'transferred' });
      expect(response.headers['set-cookie']).toBeUndefined();
      // The password check's own sign-in creates a session as a side effect;
      // it must be signed back out before this returns, leaving the session
      // table exactly as it was before the call (the raw test-harness
      // session used to authenticate the HTTP request itself, untouched).
      const sessionsAfter = await testDb
        .select()
        .from(session)
        .where(eq(session.userId, fixture.dualMemberAB));
      expect(sessionsAfter).toHaveLength(sessionsBefore.length);
    });
  });
});

describe('accepting a Ministry Invitation while its Ministry asks for availability', () => {
  const ASKED_AT = '2026-12-01T12:00:00.000Z';
  const checkManager = buildAvailabilityCheckManager({
    db: testDb,
    notifications: schedulingNotifications,
  });
  const churchId = () => ChurchId.from(fixture.churchA.id);
  const ministryId = () => MinistryId.from(fixture.ministryOneA);

  beforeEach(() => {
    setTestClock({ instant: parseInstant({ value: ASKED_AT }) });
  });

  afterEach(() => {
    resetClock();
  });

  /**
   * Worship asked for March: its one Shift needs the fixture Role, which
   * existingChurchMemberA already holds, so one check is open before anyone joins.
   */
  async function asking() {
    const schedule = await seedAskableSchedule({
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
      roleId: fixture.roleInMinistryOneA,
      holderUserId: fixture.existingChurchMemberA,
    });
    const cycleId = CycleId.from(schedule.cycle.id);
    await checkManager.askSchedule({
      churchId: churchId(),
      ministryId: ministryId(),
      cycleId,
    });
    return { ...schedule, cycleId };
  }

  /**
   * Minting under the test clock (ASKED_AT) dates both invitations' expiry from it, while the
   * acceptance checks the real time: keep them open for an hour from now.
   */
  async function keepUnexpired(invitationId: string) {
    const expiresAt = new Date(Date.now() + 60 * 60_000);
    const [minted] = await testDb
      .update(ministryInvitation)
      .set({ expiresAt })
      .where(eq(ministryInvitation.id, invitationId))
      .returning({ churchInvitationId: ministryInvitation.churchInvitationId });
    if (minted?.churchInvitationId) {
      await testDb
        .update(churchInvitation)
        .set({ expiresAt })
        .where(eq(churchInvitation.id, minted.churchInvitationId));
    }
  }

  const answers = (cycleId: CycleId) =>
    checkManager.listCycleCheckStatuses({
      churchId: churchId(),
      ministryId: ministryId(),
      cycleId,
    });

  /** adminB, a User of Church B, offered Worship as a Volunteer with these Roles. */
  async function acceptWorshipAsAdminB(roleIds: string[]) {
    const invitation = await invitationManager.mint({
      churchId: churchId(),
      ministryId: ministryId(),
      inviterId: UserId.from(fixture.adminA),
      email: `${fixture.adminB}@fixture.test`,
      ministryAccessLevel: 'volunteer',
      roleIds: roleIds.map((id) => RoleId.from(id)),
    });
    await keepUnexpired(invitation.id);
    await testDb.delete(outboxMessage);
    const cookie = await createSessionCookie({ userId: fixture.adminB });
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
      headers: { cookie },
      payload: await reviewedAcceptance({
        invitationId: invitation.id,
        cookie,
      }),
    });
    expect(response.json()).toMatchObject({ kind: 'full-success' });
    return volunteerIdOf(fixture.adminB);
  }

  async function volunteerIdOf(userId: string) {
    const [profile] = await testDb
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(
        and(
          eq(volunteer.userId, userId),
          eq(volunteer.churchId, fixture.churchA.id),
          isNull(volunteer.leftAt),
        ),
      );
    return profile?.id ?? '';
  }

  async function queued() {
    const rows = await testDb.select().from(outboxMessage);
    return rows.map(
      (row) => row.payload as { kind: string; to: { userId: string } },
    );
  }

  async function checksOf(volunteerId: string) {
    return testDb
      .select({
        cycleId: availabilityCheck.cycleId,
        state: availabilityCheck.state,
        withdrawnAt: availabilityCheck.withdrawnAt,
      })
      .from(availabilityCheck)
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .where(eq(ministryMembership.volunteerId, volunteerId));
  }

  it('opens the check at once, pending in the leader answers list, with no availability_opened', async () => {
    const { cycleId } = await asking();
    expect((await answers(cycleId)).asked).toBe(1);

    const joiner = await acceptWorshipAsAdminB([fixture.roleInMinistryOneA]);

    expect(await checksOf(joiner)).toEqual([
      { cycleId, state: 'pending', withdrawnAt: null },
    ]);
    const after = await answers(cycleId);
    expect(after.asked).toBe(2);
    expect(after.statuses.find((row) => row.volunteerId === joiner)).toEqual({
      volunteerId: joiner,
      volunteerName: 'Fixture Admin B',
      state: 'pending',
      unavailableShiftCount: 0,
      shiftCount: 1,
    });
    expect(
      (await queued()).filter(({ kind }) => kind === 'availability_opened'),
    ).toEqual([]);
  });

  it('opens no check for a joiner without a Role some Shift needs', async () => {
    const { cycleId } = await asking();

    const unneeded = await buildRole({
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
      name: 'Unneeded',
    });

    const joiner = await acceptWorshipAsAdminB([unneeded.id]);

    expect(await checksOf(joiner)).toEqual([]);
    expect((await answers(cycleId)).asked).toBe(1);
  });

  it('opens no check once the Schedule is published', async () => {
    const { cycleId, participation } = await asking();
    await testDb
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, participation.id));

    const joiner = await acceptWorshipAsAdminB([fixture.roleInMinistryOneA]);

    expect(await checksOf(joiner)).toEqual([]);
    expect((await answers(cycleId)).asked).toBe(1);
  });

  it('lets Remind reach the joiner, with the cooldown unchanged', async () => {
    const { cycleId } = await asking();
    const cooldownEnd = '2026-12-02T12:00:00.000Z';
    await checkManager.remindSchedule({
      churchId: churchId(),
      ministryId: ministryId(),
      cycleId,
    });
    expect((await answers(cycleId)).remindAvailableAt).toEqual(
      parseInstant({ value: cooldownEnd }),
    );

    const joiner = await acceptWorshipAsAdminB([fixture.roleInMinistryOneA]);

    expect((await answers(cycleId)).remindAvailableAt).toEqual(
      parseInstant({ value: cooldownEnd }),
    );
    setTestClock({ instant: parseInstant({ value: cooldownEnd }) });
    expect(
      await checkManager.remindSchedule({
        churchId: churchId(),
        ministryId: ministryId(),
        cycleId,
      }),
    ).toMatchObject({ remindedCount: 2, newCheckCount: 0 });
    expect(
      (await queued())
        .filter(({ kind }) => kind === 'availability_reminder')
        .map(({ to }) => to.userId)
        .sort(),
    ).toEqual([fixture.adminB, fixture.existingChurchMemberA].sort());
    expect(await checksOf(joiner)).toHaveLength(1);
  });

  describe('when a Publish overlaps', () => {
    const { schedulePublisher } =
      createSchedulingManagers().participationModules;
    const lockSchedule = (participationId: string) =>
      `SELECT id FROM ministry_participation WHERE id = '${participationId}' FOR NO KEY UPDATE`;

    /** The holder is drafted on the Shift, so the Schedule has an Assignment to publish. */
    async function publishable() {
      const schedule = await asking();
      await buildAssignment({
        db: testDb,
        churchId: fixture.churchA.id,
        participationId: schedule.participation.id,
        shiftId: schedule.shift.id,
        volunteerId: schedule.holder.id,
        roleId: fixture.roleInMinistryOneA,
        shiftRequirementId: schedule.requirement.id,
        status: 'draft',
      });
      const invitation = await invitationManager.mint({
        churchId: churchId(),
        ministryId: ministryId(),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.adminB}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      });
      await keepUnexpired(invitation.id);
      const cookie = await createSessionCookie({ userId: fixture.adminB });
      const payload = await reviewedAcceptance({
        invitationId: invitation.id,
        cookie,
      });
      await testDb.delete(outboxMessage);
      const accept = () =>
        app.inject({
          method: 'POST',
          url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
          headers: { cookie },
          payload,
        });
      const publish = () =>
        schedulePublisher.publishCycle({
          churchId: churchId(),
          cycleId: schedule.cycleId,
          ministryId: ministryId(),
          userId: UserId.from(fixture.adminA),
          confirmBelowFull: true,
        });
      return { ...schedule, accept, publish };
    }

    it('opens no check for an acceptance that waited behind a Publish', async () => {
      const { participation, accept, publish } = await publishable();

      const [, accepted] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [publish, accept],
      })) as [unknown, Awaited<ReturnType<typeof accept>>];

      expect(accepted.json()).toMatchObject({ kind: 'full-success' });
      expect(await checksOf(await volunteerIdOf(fixture.adminB))).toEqual([]);
      expect(
        (await queued()).filter(({ kind }) => kind === 'availability_opened'),
      ).toEqual([]);
    });

    it('keeps the check of an acceptance that committed before a Publish', async () => {
      const { cycleId, participation, accept, publish } = await publishable();

      const [accepted] = (await holding({
        lock: lockSchedule(participation.id),
        steps: [accept, publish],
      })) as [Awaited<ReturnType<typeof accept>>];

      expect(accepted.json()).toMatchObject({ kind: 'full-success' });
      expect(await checksOf(await volunteerIdOf(fixture.adminB))).toEqual([
        { cycleId, state: 'pending', withdrawnAt: null },
      ]);
    });
  });

  it('opens the check of a Volunteer Transfer into the asking Ministry, with no availability_opened', async () => {
    const { cycleId } = await asking();
    const [invitation] = await testDb
      .insert(ministryInvitation)
      .values({
        churchId: fixture.churchA.id,
        ministryId: fixture.ministryOneA,
        inviteeUserId: fixture.dualMemberAB,
        ministryAccessLevel: 'volunteer',
        inviterId: fixture.adminA,
        expiresAt: new Date(Date.now() + 60 * 60_000),
      })
      .returning({ id: ministryInvitation.id });
    await testDb.insert(ministryInvitationRole).values({
      churchId: fixture.churchA.id,
      ministryInvitationId: invitation?.id ?? '',
      roleId: fixture.roleInMinistryOneA,
    });
    await testDb.insert(account).values({
      id: crypto.randomUUID(),
      accountId: fixture.dualMemberAB,
      providerId: 'credential',
      userId: fixture.dualMemberAB,
      password: await hashPassword('correct horse battery staple'),
    });
    await testDb.delete(outboxMessage);
    const cookie = await createSessionCookie({ userId: fixture.dualMemberAB });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/redemption/transfer/${invitation?.id}/confirm`,
      headers: { cookie },
      payload: {
        destinationChurchName: fixture.churchA.name,
        password: 'correct horse battery staple',
        idempotencyKey: crypto.randomUUID(),
      },
    });

    expect(response.json()).toMatchObject({ kind: 'transferred' });
    const joiner = await volunteerIdOf(fixture.dualMemberAB);
    expect(await checksOf(joiner)).toEqual([
      { cycleId, state: 'pending', withdrawnAt: null },
    ]);
    expect((await answers(cycleId)).asked).toBe(2);
    expect(
      (await queued()).filter(({ kind }) => kind === 'availability_opened'),
    ).toEqual([]);
  });
});

describe('accepting an invitation of the old Church while leaving it by Volunteer Transfer', () => {
  const PASSWORD = 'correct horse battery staple';

  /** dualMemberAB serves in Church B, and holds a leader offer of a second Ministry there and an offer of Church A. */
  async function bothOffers() {
    const userId = fixture.dualMemberAB;
    const { churchA, churchB, adminA, adminB } = fixture;
    const secondInB = await buildMinistry({
      db: testDb,
      churchId: churchB.id,
      name: 'Second in B',
    });
    const offer = { db: testDb, inviteeUserId: userId };
    const expiresAt = new Date(Date.now() + 60 * 60_000);
    const intoA = await buildMinistryInvitation({
      ...offer,
      churchId: churchA.id,
      ministryId: fixture.ministryOneA,
      inviterId: adminA,
      ministryAccessLevel: 'volunteer',
      expiresAt,
    });
    const intoB = await buildMinistryInvitation({
      ...offer,
      churchId: churchB.id,
      ministryId: secondInB.id,
      inviterId: adminB,
      ministryAccessLevel: 'leader',
      expiresAt,
    });
    await testDb.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: await hashPassword(PASSWORD),
    });
    const cookie = await createSessionCookie({ userId });
    const payload = await reviewedAcceptance({
      invitationId: intoB.id,
      cookie,
    });
    const transfer = () =>
      app.inject({
        method: 'POST',
        url: `/api/v1/redemption/transfer/${intoA.id}/confirm`,
        headers: { cookie },
        payload: {
          destinationChurchName: churchA.name,
          password: PASSWORD,
          idempotencyKey: crypto.randomUUID(),
        },
      });
    const accept = () =>
      app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${intoB.id}/accept`,
        headers: { cookie },
        payload,
      });
    return { transfer, accept, secondInB };
  }

  /** Every Ministry Membership the person holds, and whether its profile has left. */
  async function membershipsHeld() {
    const rows = await testDb
      .select({
        ministryId: ministryMembership.ministryId,
        status: ministryMembership.status,
        leftAt: volunteer.leftAt,
      })
      .from(ministryMembership)
      .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
      .where(eq(volunteer.userId, fixture.dualMemberAB))
      .orderBy(asc(ministryMembership.joinedAt), asc(ministryMembership.id));
    return rows.map(({ ministryId, status, leftAt }) => ({
      ministryId,
      status,
      profile: leftAt ? 'left' : 'current',
    }));
  }

  const oneByOne = async (
    requests: (() => Promise<LightMyRequestResponse>)[],
  ) => {
    const answers: LightMyRequestResponse[] = [];
    for (const send of requests) answers.push(await send());
    return answers;
  };
  // Each stops where only its own insert needs the Church: the transfer after it
  // retired the old profile, the acceptance after it read that profile as current.
  const atOnce = ({ church }: { church: string }) => {
    const lock = `SELECT 1 FROM church WHERE id = '${church}' FOR UPDATE`;
    return async (requests: (() => Promise<LightMyRequestResponse>)[]) =>
      (await holding({ lock, steps: requests })) as LightMyRequestResponse[];
  };

  it.each([
    'one after the other',
    'at the same moment',
  ])('gives nothing in the old Church once the transfer has won, sent %s', async (sent) => {
    const { transfer, accept, secondInB } = await bothOffers();
    const run =
      sent === 'at the same moment'
        ? atOnce({ church: fixture.churchA.id })
        : oneByOne;

    const [transferred, accepted] = await run([transfer, accept]);

    expect(transferred?.json()).toMatchObject({ kind: 'transferred' });
    expect(accepted?.statusCode).toBe(200);
    expect(accepted?.json()).toEqual({
      kind: 'church-only',
      sourceChurchName: fixture.churchA.name,
      destinationChurchId: fixture.churchB.id,
      destinationChurchName: fixture.churchB.name,
      ministryInvitationId: expect.any(String),
      ministryName: secondInB.name,
    });
    expect(await membershipsHeld()).toEqual([
      {
        ministryId: fixture.ministryInB,
        status: 'inactive',
        profile: 'left',
      },
      {
        ministryId: fixture.ministryOneA,
        status: 'active',
        profile: 'current',
      },
    ]);
  });

  it.each([
    'one after the other',
    'at the same moment',
  ])('ends what the acceptance gave once it has won, sent %s', async (sent) => {
    const { transfer, accept, secondInB } = await bothOffers();
    const run =
      sent === 'at the same moment'
        ? atOnce({ church: fixture.churchB.id })
        : oneByOne;

    const [accepted, transferred] = await run([accept, transfer]);

    expect(accepted?.json()).toMatchObject({ kind: 'full-success' });
    expect(transferred?.json()).toMatchObject({ kind: 'transferred' });
    expect(await membershipsHeld()).toEqual([
      {
        ministryId: fixture.ministryInB,
        status: 'inactive',
        profile: 'left',
      },
      { ministryId: secondInB.id, status: 'inactive', profile: 'left' },
      {
        ministryId: fixture.ministryOneA,
        status: 'active',
        profile: 'current',
      },
    ]);
  });
});

interface HolderInput {
  lock: string;
  steps: (() => Promise<unknown>)[];
}

/**
 * Holds a row lock in its own transaction while each step starts and queues
 * behind it, in order, then lets them all run: the steps take the lock in
 * the order given.
 */
async function holding({ steps, lock }: HolderInput) {
  const holder = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await holder.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(lock);
    const pending: Promise<unknown>[] = [];
    for (const step of steps) {
      pending.push(step());
      await waitForLockWaiters({ holder, count: pending.length });
    }
    await holder.query('COMMIT');
    return await Promise.all(pending);
  } finally {
    await holder.end();
  }
}

interface WaitForLockWaitersInput {
  holder: pg.Client;
  count: number;
}

async function waitForLockWaiters({ holder, count }: WaitForLockWaitersInput) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    await holder.query('SELECT pg_stat_clear_snapshot()');
    const { rows } = await holder.query(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0].waiting >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`fewer than ${count} requests reached a lock`);
}
