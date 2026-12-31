import {
  accessGrant,
  actuallyServes,
  availabilityCheck,
  churchModule,
  cycle,
  ministryInvitation,
  ministryParticipation,
  ministrySchedulingSettings,
  shiftRequirement,
  swapRequest,
} from '@church/db';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationKind } from '@/main/di/notification-kinds.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { Notification } from '@/modules/core/domain/entities/notification';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { buildAssignment } from '@/seeds/builders/scheduling';
import { notificationKindCases } from '@/tests/main/di/notification-kind-cases';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';
import {
  seedInclusion,
  seedRequirement,
  seedRole,
  seedRoleQualification,
  seedShift,
  seedVolunteerMembership,
} from '@/tests/test-support/scheduling-schedule.helpers';

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);

const kinds = createMinistryInvitationTestHarness({ db }).buildKinds({
  emailSender: {} as never,
});

beforeEach(resetSchedulingPhase3Db);

/** One Shift tomorrow in an Open Cycle, with one request of each kind waiting on it. */
async function seedRequests() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId: churchId, ministryAId: ministryId } = base;
  const { id: cycleId } = await createSchedulingPhase3Cycle({
    churchId,
    name: 'Current',
    startDate: inHours(-240),
    endDate: inHours(240),
    state: 'open',
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId,
    ministryId,
    cycleId,
    title: 'Sunday Service',
    start: inHours(-24),
    end: inHours(48),
    status: 'scheduled',
  });
  const participationId = graph.participation.id;
  await seedInclusion({
    churchId,
    participationId,
    eventTimeBlockId: graph.eventTimeBlock.id,
  });
  const role = await seedRole({ churchId, ministryId, name: 'Teacher' });
  const { volunteer, membership } = await seedVolunteerMembership({
    churchId,
    ministryId,
    name: 'Maria Souza',
    email: 'maria@test.com',
    // A leader who serves too, so she may do all that a notice asks.
    ministryAccessLevel: 'leader',
  });
  await buildChurchMembership({
    db,
    churchId,
    userId: volunteer.userId,
    accessLevel: 'member',
  });
  await seedRoleQualification({
    churchId,
    membershipId: membership.id,
    roleId: role.id,
  });
  const shift = await seedShift({
    churchId,
    participationId,
    eventTimeBlockId: graph.eventTimeBlock.id,
    startTime: inHours(24),
    endTime: inHours(26),
    label: 'Morning',
  });
  const requirement = await seedRequirement({
    churchId,
    participationId,
    shiftId: shift.id,
    roleId: role.id,
    peopleNeeded: 1,
  });
  const assigned = await buildAssignment({
    db,
    churchId,
    participationId,
    shiftId: shift.id,
    volunteerId: volunteer.id,
    roleId: role.id,
    shiftRequirementId: requirement.id,
    status: 'pending',
  });
  const [swap] = await db
    .insert(swapRequest)
    .values({
      churchId,
      assignmentId: assigned.id,
      status: 'open',
      raisedBy: volunteer.userId,
    })
    .returning();
  const [check] = await db
    .insert(availabilityCheck)
    .values({ churchId, cycleId, ministryMembershipId: membership.id })
    .returning();
  const invitation = await buildMinistryInvitation({
    db,
    churchId,
    ministryId,
    inviteeUserId: volunteer.userId,
    inviterId: base.adminUserId,
    expiresAt: inHours(24),
  });
  if (!swap || !check) throw new Error('Requests not seeded');
  return {
    base,
    cycleId,
    ministryId,
    readerId: volunteer.userId,
    participationId,
    shiftId: shift.id,
    swapId: swap.id,
    checkId: check.id,
    invitationId: invitation.id,
  };
}

type Seeded = Awaited<ReturnType<typeof seedRequests>>;

const notice = (kind: NotificationKind, data: Record<string, unknown> = {}) =>
  new Notification({
    props: {
      kind,
      data: { ...notificationKindCases[kind].payload.data, ...data },
    } as never,
    id: kind,
  });

/** The kinds that still ask for something, out of one notice of each. */
async function askingKinds({
  seeded,
  churchId = seeded.base.churchAId,
}: {
  seeded: Seeded;
  churchId?: string;
}) {
  const { cycleId, ministryId, swapId, checkId, invitationId, readerId } =
    seeded;
  const asking = await kinds.listNeedingAction({
    owner: { userId: UserId.from(readerId), churchId: ChurchId.from(churchId) },
    notices: [
      notice('ministry_invitation', { ministryInvitationId: invitationId }),
      notice('availability_opened', { checkId }),
      notice('availability_reminder', { checkId }),
      notice('swap_request', { swapRequestId: swapId, ministryId }),
      notice('cycle_ready_to_prepare', {
        cycleId,
        ministries: [{ id: ministryId, name: 'Kids' }],
      }),
      notice('schedule_published'),
    ],
  });
  return [...asking].sort();
}

const ALL = [
  'availability_opened',
  'availability_reminder',
  'cycle_ready_to_prepare',
  'ministry_invitation',
  'swap_request',
];
const without = (...settled: string[]) =>
  ALL.filter((kind) => !settled.includes(kind));

describe('which notices still ask for something', () => {
  it('says so of every open request, never of a notice that asks nothing', async () => {
    expect(await askingKinds({ seeded: await seedRequests() })).toEqual(ALL);
  });

  it('answers for the Church the inbox was read in alone', async () => {
    const seeded = await seedRequests();
    expect(
      await askingKinds({ seeded, churchId: seeded.base.churchBId }),
    ).toEqual([]);
  });

  it.each([
    'covered',
    'kept',
    'withdrawn',
  ] as const)('drops a Swap request once it is %s', async (status) => {
    const seeded = await seedRequests();
    await db
      .update(swapRequest)
      .set({ status })
      .where(eq(swapRequest.id, seeded.swapId));
    expect(await askingKinds({ seeded })).toEqual(without('swap_request'));
  });

  it('drops a Swap request and an ask whose only Shift is over', async () => {
    const seeded = await seedRequests();
    vi.useFakeTimers({ toFake: ['Date'], now: inHours(27) });
    try {
      expect(await askingKinds({ seeded })).toEqual(['cycle_ready_to_prepare']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops an ask once it is answered', async () => {
    const seeded = await seedRequests();
    await db
      .update(availabilityCheck)
      .set({ state: 'confirmed', confirmedAt: new Date() })
      .where(eq(availabilityCheck.id, seeded.checkId));
    expect(await askingKinds({ seeded })).toEqual(
      without('availability_opened', 'availability_reminder'),
    );
  });

  it('drops an ask once it is withdrawn', async () => {
    const seeded = await seedRequests();
    await db
      .update(availabilityCheck)
      .set({ withdrawnAt: new Date() })
      .where(eq(availabilityCheck.id, seeded.checkId));
    expect(await askingKinds({ seeded })).toEqual(
      without('availability_opened', 'availability_reminder'),
    );
  });

  it('keeps a published ask only while its Shift has an open spot', async () => {
    const seeded = await seedRequests();
    await db
      .update(ministryParticipation)
      .set({ state: 'published' })
      .where(eq(ministryParticipation.id, seeded.participationId));
    expect(await askingKinds({ seeded })).toEqual(
      without(
        'availability_opened',
        'availability_reminder',
        'cycle_ready_to_prepare',
      ),
    );

    await db
      .update(shiftRequirement)
      .set({ peopleNeeded: 2 })
      .where(eq(shiftRequirement.shiftId, seeded.shiftId));
    expect(await askingKinds({ seeded })).toEqual(
      without('cycle_ready_to_prepare'),
    );
  });

  it('drops a Cycle to prepare once its Schedule is asked, or the Cycle is Past', async () => {
    const seeded = await seedRequests();
    await db
      .update(cycle)
      .set({ state: 'past' })
      .where(eq(cycle.id, seeded.cycleId));
    expect(await askingKinds({ seeded })).toEqual([
      'ministry_invitation',
      'swap_request',
    ]);

    await db
      .update(cycle)
      .set({ state: 'open' })
      .where(eq(cycle.id, seeded.cycleId));
    await db
      .update(ministryParticipation)
      .set({ state: 'availability_requested' })
      .where(eq(ministryParticipation.id, seeded.participationId));
    expect(await askingKinds({ seeded })).toEqual(
      without('cycle_ready_to_prepare'),
    );
  });

  it('keeps a Cycle to prepare for a Ministry with no block yet, until its leader saves that it does not serve', async () => {
    const seeded = await seedRequests();
    await db
      .delete(actuallyServes)
      .where(eq(actuallyServes.ministryId, seeded.ministryId));
    expect(await askingKinds({ seeded })).toContain('cycle_ready_to_prepare');

    await db
      .update(ministryParticipation)
      .set({ touchedAt: new Date() })
      .where(eq(ministryParticipation.id, seeded.participationId));
    expect(await askingKinds({ seeded })).not.toContain(
      'cycle_ready_to_prepare',
    );
  });

  it.each([
    { state: 'off', set: { isOn: false } },
    { state: 'locked', set: { lockedSince: inHours(-1) } },
  ])('drops all of Scheduling’s while its Module is $state (#2074)', async ({
    set,
  }) => {
    const seeded = await seedRequests();
    await db
      .update(churchModule)
      .set(set)
      .where(eq(churchModule.churchId, seeded.base.churchAId));
    expect(await askingKinds({ seeded })).toEqual(['ministry_invitation']);
  });

  it('drops what only a leader may do once the reader leads no more (#2074)', async () => {
    const seeded = await seedRequests();
    await db.delete(accessGrant).where(eq(accessGrant.userId, seeded.readerId));
    expect(await askingKinds({ seeded })).toEqual(
      without('cycle_ready_to_prepare', 'swap_request'),
    );
  });

  it('a Ministry that stops serving finishes the blocks it has and is asked for no others (#2074)', async () => {
    const seeded = await seedRequests();
    const { ministryId } = seeded;
    await db
      .insert(ministrySchedulingSettings)
      .values({
        ministryId,
        churchId: seeded.base.churchAId,
        stopRequestedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: ministrySchedulingSettings.ministryId,
        set: { stopRequestedAt: new Date() },
      });
    expect(await askingKinds({ seeded })).toEqual(ALL);

    await db
      .delete(actuallyServes)
      .where(eq(actuallyServes.ministryId, ministryId));
    expect(await askingKinds({ seeded })).not.toContain(
      'cycle_ready_to_prepare',
    );
  });

  it.each([
    { state: 'accepted', set: { status: 'accepted' as const } },
    { state: 'revoked', set: { status: 'canceled' as const } },
    { state: 'expired', set: { expiresAt: inHours(-1) } },
  ])('drops an invitation once it is $state', async ({ set }) => {
    const seeded = await seedRequests();
    await db
      .update(ministryInvitation)
      .set(set)
      .where(eq(ministryInvitation.id, seeded.invitationId));
    expect(await askingKinds({ seeded })).toEqual(
      without('ministry_invitation'),
    );
  });
});
