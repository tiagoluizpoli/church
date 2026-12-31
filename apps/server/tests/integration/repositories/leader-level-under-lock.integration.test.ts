import { member } from '@church/db';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { waitForLockWaiter } from '@/tests/test-support/paused-calls';

const NOW = new Date('2026-09-15T12:00:00.000Z');
const EXPIRES_AT = new Date('2026-12-01T00:00:00Z');

const unitOfWork = new DrizzleUnitOfWork({ db: testDb });
const redemptions = new DrizzleRedemptionRepository({
  db: testDb,
  volunteerRepository: new DrizzleVolunteerRepository({ db: testDb }),
});
const memberships = new DrizzleMinistryMembershipRepository({ db: testDb });
const transfers = new DrizzleVolunteerTransferRepository({ db: testDb });

let fixture: TwoChurchIdentityFixture;
let churchB: ChurchId;
let person: UserId;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  churchB = ChurchId.from(fixture.churchB.id);
  person = UserId.from(fixture.dualMemberAB);
});

/**
 * Runs `work` while the person's acceptance of a leader offer is written but not
 * committed, and commits it only once `work` waits for a lock. They volunteer in
 * that Ministry already, so the acceptance makes them its leader.
 */
async function whileBecomingLeader<T>(work: () => Promise<T>): Promise<T> {
  const offer = await buildMinistryInvitation({
    db: testDb,
    churchId: churchB,
    ministryId: fixture.ministryInB,
    inviteeUserId: person,
    inviterId: fixture.adminB,
    expiresAt: EXPIRES_AT,
    ministryAccessLevel: 'leader',
  });
  let waiting: Promise<T> | undefined;
  await unitOfWork.run(async (tx) => {
    await redemptions.acceptPendingMinistryInvitation({
      churchId: churchB,
      ministryInvitationId: MinistryInvitationId.from(offer.id),
      userId: person,
      acceptedAt: NOW,
      correlationId: 'becoming-leader',
      auditAction: 'ministry_acceptance',
      tx,
    });
    waiting = work();
    await waitForLockWaiter();
  });
  if (!waiting) throw new Error('The waiting work never started');
  return waiting;
}

describe('a leader level that changes while another transaction waits for the lock', () => {
  it('is the new one for who then changes the Ministry Membership', async () => {
    const [churchMembership] = await testDb
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, person), eq(member.organizationId, churchB)))
      .limit(1);
    const target = await whileBecomingLeader(() =>
      unitOfWork.run((tx) =>
        memberships.lockTarget({
          churchId: churchB,
          memberId: churchMembership?.id ?? '',
          membershipId: fixture.dualMemberABMembershipInB,
          tx,
        }),
      ),
    );
    expect(target?.ministryAccessLevel).toBe('leader');
  });

  it('is the new one for the digest of a Volunteer Transfer', async () => {
    const intoChurchA = await buildMinistryInvitation({
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
      inviteeUserId: person,
      inviterId: fixture.adminA,
      expiresAt: EXPIRES_AT,
      ministryAccessLevel: 'volunteer',
    });
    const outcome = await whileBecomingLeader(() =>
      unitOfWork.run((tx) =>
        transfers.executeTransfer({
          userId: person,
          ministryInvitationId: MinistryInvitationId.from(intoChurchA.id),
          sourceChurchId: churchB,
          destinationChurchId: ChurchId.from(fixture.churchA.id),
          confirmedAt: NOW,
          correlationId: 'transfer',
          endMemberships: async () => [],
          tx,
        }),
      ),
    );
    if (outcome.kind !== 'transferred') throw new Error(outcome.kind);
    // They had just become its only leader, so the admins are told it has none.
    expect(outcome.digests).toEqual([
      {
        kind: 'transfer_leaderless_ministry',
        ministryId: fixture.ministryInB,
        recipientUserIds: [fixture.adminB],
      },
    ]);
  });
});
