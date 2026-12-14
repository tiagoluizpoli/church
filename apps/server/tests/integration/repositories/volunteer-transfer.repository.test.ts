import {
  assignment,
  assignmentAudit,
  availabilityCheck,
  church,
  identityAudit,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  ministryMembershipRole,
  ministryMembershipTeam,
  outboxMessage,
  role,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
  volunteer,
  volunteerTransfer,
} from '@church/db';
import { fromDate, parseCalendarDay, parseInstant } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ChurchId,
  MinistryId,
  MinistryInvitationId,
  UserId,
  VolunteerId,
} from '@/domain/branded-ids';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories';
import { DrizzleVolunteerTransferRepository } from '@/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { buildSector } from '@/seeds/builders/ministry';
import {
  buildAssignedShift,
  buildCycle,
  buildEvent,
  buildMinistryParticipation,
} from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import {
  buildDrizzleMembershipChanges,
  endTransferredThrough,
} from '@/tests/test-support/membership-changes';

const COMMIT = new Date('2026-09-15T12:00:00.000Z');
const CORRELATION_ID = 'transfer-corr-0001';

const repository = new DrizzleVolunteerTransferRepository({ db: testDb });
const unitOfWork = new DrizzleUnitOfWork({ db: testDb });

interface ScheduleAssignmentIds {
  untouchedBefore: string;
  cancelledAfter: string;
  startedRunning: string;
  alreadyCancelled: string;
}

let fixture: TwoChurchIdentityFixture;
let invitationId: string;
let assignmentIds: ScheduleAssignmentIds;

interface SeedScheduleResult {
  cycleId: string;
  assignmentIds: ScheduleAssignmentIds;
  availabilityCheckId: string;
}

/**
 * Church B schedule for `dualMemberAB`: four assignments across four time
 * event time blocks, spanning the commit instant to the second.
 */
async function seedChurchBSchedule(): Promise<SeedScheduleResult> {
  const churchId = fixture.churchB.id;
  const cycle = await buildCycle({
    db: testDb,
    churchId,
    name: 'Transfer Cycle',
    startDate: parseCalendarDay({ value: '2026-09-01' }),
    endDate: parseCalendarDay({ value: '2026-10-01' }),
    state: 'draft',
  });
  const runningEvent = await buildEvent({
    db: testDb,
    churchId,
    cycleId: cycle.id,
    title: 'Transfer Sunday',
    // Event runs from before to well after the commit instant.
    start: parseInstant({ value: '2026-09-15T09:00:00Z' }),
    end: parseInstant({ value: '2026-09-15T18:00:00Z' }),
    status: 'draft',
  });
  const participation = await buildMinistryParticipation({
    db: testDb,
    churchId,
    ministryId: fixture.ministryInB,
    eventId: runningEvent.id,
    state: 'preparing',
    eventTimeBlockIds: [],
  });

  const eventTimeBlockSpecs = [
    { key: 'untouchedBefore', start: new Date(COMMIT.getTime() - 1000) },
    { key: 'cancelledAfter', start: new Date(COMMIT.getTime() + 1000) },
    {
      key: 'startedRunning',
      start: new Date('2026-09-15T11:00:00Z'),
    },
    { key: 'alreadyCancelled', start: new Date(COMMIT.getTime() + 3_600_000) },
  ] as const;

  const ids: Partial<ScheduleAssignmentIds> = {};
  for (const spec of eventTimeBlockSpecs) {
    const booked = await buildAssignedShift({
      db: testDb,
      churchId,
      eventId: runningEvent.id,
      participationId: participation.id,
      volunteerId: fixture.dualMemberABVolunteerInB,
      roleId: fixture.roleInMinistryInB,
      start: fromDate({ date: spec.start }),
      end: fromDate({ date: new Date(spec.start.getTime() + 3_600_000) }),
      status: spec.key === 'alreadyCancelled' ? 'cancelled' : 'pending',
    });
    ids[spec.key] = booked.assignment.id;
  }
  const assignmentIds = ids as ScheduleAssignmentIds;

  const check = await buildAvailabilityCheck({
    db: testDb,
    churchId,
    cycleId: cycle.id,
    ministryMembershipId: fixture.dualMemberABMembershipInB,
  });

  return { assignmentIds, availabilityCheckId: check.id, cycleId: cycle.id };
}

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
  await testDb.insert(ministryInvitationRole).values({
    churchId: fixture.churchA.id,
    ministryInvitationId: invitation?.id ?? '',
    roleId: fixture.roleInMinistryOneA,
  });
  return invitation?.id ?? '';
}

function runTransfer() {
  return unitOfWork.run((tx) =>
    repository.executeTransfer({
      userId: UserId.from(fixture.dualMemberAB),
      ministryInvitationId: MinistryInvitationId.from(invitationId),
      sourceChurchId: ChurchId.from(fixture.churchB.id),
      destinationChurchId: ChurchId.from(fixture.churchA.id),
      confirmedAt: COMMIT,
      correlationId: CORRELATION_ID,
      endMemberships: endTransferredThrough({
        db: testDb,
        churchId: ChurchId.from(fixture.churchB.id),
        userId: UserId.from(fixture.dualMemberAB),
        correlationId: CORRELATION_ID,
        at: COMMIT,
        tx,
      }),
      tx,
    }),
  );
}

let availabilityCheckId: string;
let cycleId: string;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  const schedule = await seedChurchBSchedule();
  assignmentIds = schedule.assignmentIds;
  availabilityCheckId = schedule.availabilityCheckId;
  cycleId = schedule.cycleId;
  invitationId = await seedPendingInvitationInChurchA();
});

describe('DrizzleVolunteerTransferRepository.executeTransfer', () => {
  it('cancels assignments iff their event time block starts strictly after the commit — asserted to the second', async () => {
    const outcome = await runTransfer();
    expect(outcome.kind).toBe('transferred');

    const statusOf = async (id: string) => {
      const [row] = await testDb
        .select({ status: assignment.status, reason: assignment.reason })
        .from(assignment)
        .where(eq(assignment.id, id));
      return row;
    };

    expect((await statusOf(assignmentIds.untouchedBefore))?.status).toBe(
      'pending',
    );
    expect((await statusOf(assignmentIds.startedRunning))?.status).toBe(
      'pending',
    );
    expect((await statusOf(assignmentIds.alreadyCancelled))?.status).toBe(
      'cancelled',
    );
    const cancelled = await statusOf(assignmentIds.cancelledAfter);
    expect(cancelled?.status).toBe('cancelled');
    expect(cancelled?.reason).toContain(CORRELATION_ID);

    if (outcome.kind !== 'transferred') throw new Error('unreachable');
    expect(outcome.result.withdrawnAssignmentCount).toBe(1);
  });

  it('closes open Swap requests on withdrawn Assignments as covered and clears their last-told entries, idempotently', async () => {
    const told = (assignmentId: string) => ({ assignmentId });
    await testDb.insert(swapRequest).values([
      {
        churchId: fixture.churchB.id,
        assignmentId: assignmentIds.cancelledAfter,
        status: 'open',
        raisedBy: fixture.dualMemberAB,
      },
      {
        churchId: fixture.churchB.id,
        assignmentId: assignmentIds.startedRunning,
        status: 'open',
        raisedBy: fixture.dualMemberAB,
      },
    ]);
    await testDb.insert(scheduleLastTold).values({
      churchId: fixture.churchB.id,
      ministryId: fixture.ministryInB,
      cycleId,
      volunteerId: fixture.dualMemberABVolunteerInB,
      assignments: [
        told(assignmentIds.cancelledAfter),
        told(assignmentIds.startedRunning),
      ],
    });

    await runTransfer();
    await runTransfer();

    const requests = await testDb.select().from(swapRequest);
    const statusOfRequest = (assignmentId: string) =>
      requests.find((row) => row.assignmentId === assignmentId);
    expect(statusOfRequest(assignmentIds.cancelledAfter)).toMatchObject({
      status: 'covered',
      closedBy: fixture.dualMemberAB,
    });
    expect(statusOfRequest(assignmentIds.startedRunning)?.status).toBe('open');
    const [snapshot] = await testDb.select().from(scheduleLastTold);
    expect(snapshot?.assignments).toEqual([told(assignmentIds.startedRunning)]);
  });

  it('writes one assignment_audit row per cancellation carrying the transfer correlation id', async () => {
    await runTransfer();

    const audits = await testDb
      .select()
      .from(assignmentAudit)
      .where(eq(assignmentAudit.assignmentId, assignmentIds.cancelledAfter));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: 'status_change',
      actorId: fixture.dualMemberAB,
      correlationId: CORRELATION_ID,
    });
    const untouchedAudits = await testDb
      .select()
      .from(assignmentAudit)
      .where(eq(assignmentAudit.assignmentId, assignmentIds.untouchedBefore));
    expect(untouchedAudits).toHaveLength(0);
  });

  it('retires the old profile and births a fresh destination profile', async () => {
    const outcome = await runTransfer();
    if (outcome.kind !== 'transferred') throw new Error('unreachable');

    const [oldProfile] = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.id, fixture.dualMemberABVolunteerInB));
    expect(oldProfile?.leftAt).toEqual(COMMIT);
    expect(oldProfile?.successorVolunteerId).toBe(
      outcome.result.destinationVolunteerId,
    );
    expect(oldProfile?.churchId).toBe(fixture.churchB.id);

    const [newProfile] = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.id, outcome.result.destinationVolunteerId));
    expect(newProfile).toMatchObject({
      churchId: fixture.churchA.id,
      status: 'active',
      notes: null,
      leftAt: null,
    });
  });

  it('flips former Ministry Memberships inactive with left_at while keeping Role, Team and UnavailableShift rows', async () => {
    const outcome = await runTransfer();
    if (outcome.kind !== 'transferred') throw new Error('unreachable');
    expect(outcome.result.endedMembershipCount).toBe(1);

    const [membership] = await testDb
      .select()
      .from(ministryMembership)
      .where(eq(ministryMembership.id, fixture.dualMemberABMembershipInB));
    expect(membership).toMatchObject({ status: 'inactive', leftAt: COMMIT });

    const roleRows = await testDb
      .select()
      .from(ministryMembershipRole)
      .where(
        eq(
          ministryMembershipRole.ministryMembershipId,
          fixture.dualMemberABMembershipInB,
        ),
      );
    expect(roleRows).toHaveLength(1);
    const teamRows = await testDb
      .select()
      .from(ministryMembershipTeam)
      .where(
        eq(
          ministryMembershipTeam.ministryMembershipId,
          fixture.dualMemberABMembershipInB,
        ),
      );
    expect(teamRows).toHaveLength(1);
    const [check] = await testDb
      .select()
      .from(availabilityCheck)
      .where(eq(availabilityCheck.id, availabilityCheckId));
    expect(check).toBeDefined();
  });

  it('accepts the Ministry Invitation and writes the transfer + identity audit rows', async () => {
    const outcome = await runTransfer();
    if (outcome.kind !== 'transferred') throw new Error('unreachable');

    const [invitation] = await testDb
      .select({ status: ministryInvitation.status })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, invitationId));
    expect(invitation?.status).toBe('accepted');

    const transfers = await testDb
      .select()
      .from(volunteerTransfer)
      .where(eq(volunteerTransfer.userId, fixture.dualMemberAB));
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({
      sourceChurchId: fixture.churchB.id,
      destinationChurchId: fixture.churchA.id,
      withdrawnAssignmentCount: 1,
      endedMembershipCount: 1,
      correlationId: CORRELATION_ID,
    });

    const audits = await testDb
      .select()
      .from(identityAudit)
      .where(
        and(
          eq(identityAudit.actorId, fixture.dualMemberAB),
          eq(identityAudit.action, 'volunteer_transfer'),
        ),
      );
    expect(audits).toHaveLength(1);
    expect(audits[0]?.correlationId).toBe(CORRELATION_ID);
  });

  it('is idempotent — a replay returns the original result and writes nothing new', async () => {
    const first = await runTransfer();
    if (first.kind !== 'transferred') throw new Error('unreachable');

    const second = await runTransfer();
    expect(second.kind).toBe('already-transferred');
    if (second.kind !== 'already-transferred') throw new Error('unreachable');
    expect(second.result.destinationVolunteerId).toBe(
      first.result.destinationVolunteerId,
    );

    const transfers = await testDb
      .select()
      .from(volunteerTransfer)
      .where(eq(volunteerTransfer.userId, fixture.dualMemberAB));
    expect(transfers).toHaveLength(1);
    const profiles = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.userId, fixture.dualMemberAB));
    expect(profiles).toHaveLength(2);
  });

  it('finds the completed transfer for its own User only, for a confirm replay', async () => {
    const input = {
      userId: UserId.from(fixture.dualMemberAB),
      ministryInvitationId: MinistryInvitationId.from(invitationId),
    };
    await expect(repository.findTransfer(input)).resolves.toBeNull();

    const first = await runTransfer();
    if (first.kind !== 'transferred') throw new Error('unreachable');

    await expect(repository.findTransfer(input)).resolves.toEqual(first.result);
    await expect(
      repository.findTransfer({
        ...input,
        userId: UserId.from(fixture.adminA),
      }),
    ).resolves.toBeNull();
  });

  it('is idempotent under real concurrency — a racing confirm gets the original outcome, not a false terminal failure', async () => {
    // Both calls target the same (userId, ministryInvitationId): the loser
    // blocks on the FOR UPDATE volunteer-row lock, wakes once the winner
    // commits, finds `leftAt` already set, and must re-check for the
    // committed volunteer_transfer row rather than reporting failure.
    const [first, second] = await Promise.all([runTransfer(), runTransfer()]);

    const kinds = [first.kind, second.kind].sort();
    expect(kinds).toEqual(['already-transferred', 'transferred']);
    const winner = first.kind === 'transferred' ? first : second;
    const loser = first.kind === 'transferred' ? second : first;
    if (winner.kind !== 'transferred' || loser.kind !== 'already-transferred') {
      throw new Error('unreachable');
    }
    expect(loser.result.destinationVolunteerId).toBe(
      winner.result.destinationVolunteerId,
    );

    const transfers = await testDb
      .select()
      .from(volunteerTransfer)
      .where(eq(volunteerTransfer.userId, fixture.dualMemberAB));
    expect(transfers).toHaveLength(1);
    const profiles = await testDb
      .select()
      .from(volunteer)
      .where(eq(volunteer.userId, fixture.dualMemberAB));
    expect(profiles).toHaveLength(2);
  });

  it('refuses a second transfer row for the same User and Ministry Invitation', async () => {
    expect((await runTransfer()).kind).toBe('transferred');
    const [stored] = await testDb
      .select()
      .from(volunteerTransfer)
      .where(eq(volunteerTransfer.userId, fixture.dualMemberAB));
    if (!stored) throw new Error('unreachable');
    const { id: _id, ...duplicate } = stored;

    await expect(
      testDb.insert(volunteerTransfer).values(duplicate),
    ).rejects.toMatchObject({
      cause: {
        code: '23505',
        constraint: 'volunteer_transfer_user_invitation_idx',
      },
    });
  });

  it('is a terminal failure that changes nothing when the invitation is no longer pending', async () => {
    await testDb
      .update(ministryInvitation)
      .set({ status: 'canceled' })
      .where(eq(ministryInvitation.id, invitationId));

    const outcome = await runTransfer();
    expect(outcome).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });

    const [oldProfile] = await testDb
      .select({ leftAt: volunteer.leftAt })
      .from(volunteer)
      .where(eq(volunteer.id, fixture.dualMemberABVolunteerInB));
    expect(oldProfile?.leftAt).toBeNull();
    const transfers = await testDb.select().from(volunteerTransfer);
    expect(transfers).toHaveLength(0);
  });

  it.each([
    {
      label: 'an archived destination Ministry',
      archive: () =>
        testDb
          .update(ministry)
          .set({ deletedAt: new Date() })
          .where(eq(ministry.id, fixture.ministryOneA)),
    },
    {
      label: 'an archived invited Role',
      archive: () =>
        testDb
          .update(role)
          .set({ archivedAt: new Date() })
          .where(eq(role.id, fixture.roleInMinistryOneA)),
    },
  ])('refuses the transfer into $label, changing nothing', async ({
    archive,
  }) => {
    await archive();

    expect(await runTransfer()).toEqual({
      kind: 'terminal-failure',
      reason: 'INVITATION_UNAVAILABLE',
    });

    const [oldProfile] = await testDb
      .select({ leftAt: volunteer.leftAt })
      .from(volunteer)
      .where(eq(volunteer.id, fixture.dualMemberABVolunteerInB));
    expect(oldProfile?.leftAt).toBeNull();
    expect(await testDb.select().from(volunteerTransfer)).toHaveLength(0);
    const [stillPending] = await testDb
      .select({ status: ministryInvitation.status })
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, invitationId));
    expect(stillPending?.status).toBe('pending');
  });
});

describe('DrizzleVolunteerTransferRepository.executeTransfer — digest recipients (issue #60)', () => {
  async function transferDigests() {
    const outcome = await runTransfer();
    if (outcome.kind !== 'transferred') throw new Error('unreachable');
    return outcome.digests;
  }

  async function addLeader(userId: string): Promise<void> {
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

  async function promoteDepartingVolunteerToLeader(): Promise<void> {
    await testDb
      .update(ministryMembership)
      .set({ ministryAccessLevel: 'leader' })
      .where(eq(ministryMembership.id, fixture.dualMemberABMembershipInB));
  }

  it('selects an ordinary digest with no recipients — never an escalation — when a non-leader departs a Ministry that already has no leader', async () => {
    // `ministryInB` has no leader at all; that pre-existing, unrelated state
    // must never turn a routine departure into a ChurchAdmin escalation.
    const digests = await transferDigests();

    expect(digests).toEqual([
      {
        kind: 'transfer_ministry_digest',
        ministryId: fixture.ministryInB,
        recipientUserIds: [],
      },
    ]);
  });

  it('escalates to every ChurchAdmin only when the departing Volunteer was the last active leader', async () => {
    await promoteDepartingVolunteerToLeader();

    const digests = await transferDigests();

    expect(digests).toEqual([
      {
        kind: 'transfer_leaderless_ministry',
        ministryId: fixture.ministryInB,
        recipientUserIds: [fixture.adminB],
      },
    ]);
  });

  it('selects the remaining co-leader, not an escalation, when a departing leader leaves one behind', async () => {
    await promoteDepartingVolunteerToLeader();
    await addLeader(fixture.adminB);

    const digests = await transferDigests();

    expect(digests).toEqual([
      {
        kind: 'transfer_ministry_digest',
        ministryId: fixture.ministryInB,
        recipientUserIds: [fixture.adminB],
      },
    ]);
  });

  it('selects every remaining active leader, after the departing membership ended', async () => {
    await addLeader(fixture.adminB);

    const digests = await transferDigests();

    expect(digests).toHaveLength(1);
    expect(digests[0]?.recipientUserIds).toEqual([fixture.adminB]);
    expect(digests[0]?.recipientUserIds).not.toContain(fixture.dualMemberAB);
  });

  it('writes no outbox row itself — the caller enqueues through the notification boundary', async () => {
    await addLeader(fixture.adminB);
    await runTransfer();

    expect(await testDb.select().from(outboxMessage)).toHaveLength(0);
  });

  it('is idempotent — a replay selects no digests', async () => {
    await runTransfer();
    const second = await runTransfer();

    expect(second.kind).toBe('already-transferred');
    expect(second).not.toHaveProperty('digests');
  });

  it('selects one digest per Ministry, not one per withdrawn assignment — twelve vacated shifts must not mean twelve emails', async () => {
    // Two more future, confirmed assignments in the same Ministry — on top of
    // the one `seedChurchBSchedule` already seeded (`cancelledAfter`), for
    // three withdrawn assignments total in this one Ministry.
    const churchId = fixture.churchB.id;
    const cycle = await buildCycle({
      db: testDb,
      churchId,
      name: 'Second Cycle',
      // Non-overlapping with `seedChurchBSchedule`'s cycle — Cycle
      // date ranges for a Church must not overlap.
      startDate: parseCalendarDay({ value: '2027-01-01' }),
      endDate: parseCalendarDay({ value: '2027-02-01' }),
      state: 'draft',
    });
    const extraEvent = await buildEvent({
      db: testDb,
      churchId,
      cycleId: cycle.id,
      title: 'Extra Assignments Event',
      start: fromDate({ date: new Date(COMMIT.getTime() - 1000) }),
      end: fromDate({ date: new Date(COMMIT.getTime() + 24 * 3_600_000) }),
      status: 'draft',
    });
    const extraParticipation = await buildMinistryParticipation({
      db: testDb,
      churchId,
      ministryId: fixture.ministryInB,
      eventId: extraEvent.id,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    for (const offsetMs of [2_000, 3_000]) {
      const start = new Date(COMMIT.getTime() + offsetMs);
      await buildAssignedShift({
        db: testDb,
        churchId,
        eventId: extraEvent.id,
        participationId: extraParticipation.id,
        volunteerId: fixture.dualMemberABVolunteerInB,
        roleId: fixture.roleInMinistryInB,
        start: fromDate({ date: start }),
        end: fromDate({ date: new Date(start.getTime() + 3_600_000) }),
        status: 'pending',
      });
    }

    const outcome = await runTransfer();
    if (outcome.kind !== 'transferred') throw new Error('unreachable');
    expect(outcome.result.withdrawnAssignmentCount).toBe(3);

    expect(outcome.digests).toHaveLength(1);
    expect(outcome.digests[0]?.ministryId).toBe(fixture.ministryInB);
  });
});

describe('DrizzleVolunteerTransferRepository.getDigestDetails', () => {
  it('resolves the Ministry name, the retired Volunteer’s display name, and the withdrawn assignment for this Ministry only', async () => {
    await runTransfer();

    const details = await repository.getDigestDetails({
      churchId: ChurchId.from(fixture.churchB.id),
      ministryId: MinistryId.from(fixture.ministryInB),
      volunteerId: VolunteerId.from(fixture.dualMemberABVolunteerInB),
      recipientUserId: UserId.from(fixture.adminB),
    });

    expect(details.ministryName).toContain('Hospitality');
    expect(details.volunteerName).toBe('Fixture Dual Member AB');
  });

  it('reads the former Church and the recipient', async () => {
    await testDb
      .update(church)
      .set({ timezone: 'America/Sao_Paulo' })
      .where(eq(church.id, fixture.churchB.id));
    await runTransfer();

    const details = await repository.getDigestDetails({
      churchId: ChurchId.from(fixture.churchB.id),
      ministryId: MinistryId.from(fixture.ministryInB),
      volunteerId: VolunteerId.from(fixture.dualMemberABVolunteerInB),
      recipientUserId: UserId.from(fixture.adminB),
    });

    expect(details).toMatchObject({
      churchName: fixture.churchB.name,
      churchTimezone: 'America/Sao_Paulo',
      recipientName: 'Fixture Admin B',
    });
  });
});

describe('SchedulingMinistryMembershipChange.apply — a transferred end', () => {
  const [answer] = buildDrizzleMembershipChanges({ db: testDb });

  async function endTransferred() {
    if (!answer) throw new Error('unreachable');
    const facts = await unitOfWork.run((tx) =>
      answer.apply({
        churchId: ChurchId.from(fixture.churchB.id),
        membership: {
          membershipId: fixture.dualMemberABMembershipInB,
          ministryId: MinistryId.from(fixture.ministryInB),
          subjectUserId: UserId.from(fixture.dualMemberAB),
        },
        change: {
          kind: 'ended',
          reason: 'transferred',
          volunteerId: VolunteerId.from(fixture.dualMemberABVolunteerInB),
          correlationId: CORRELATION_ID,
        },
        at: fromDate({ date: COMMIT }),
        tx,
      }),
    );
    return facts.withdrawn ?? [];
  }

  it('reports the withdrawn assignment for this Ministry only', async () => {
    const withdrawn = await endTransferred();

    expect(withdrawn.map(({ ministryId }) => ministryId)).toEqual([
      fixture.ministryInB,
    ]);
    const assignments = withdrawn[0]?.assignments ?? [];
    expect(assignments).toHaveLength(1);
    expect(assignments[0]).toMatchObject({
      eventTitle: 'Transfer Sunday',
      roleName: expect.stringContaining('Greeter'),
    });
  });

  it('reads the actual Shift bounds and Sector, never the EventTimeBlock bounds', async () => {
    // The Shift sits inside its EventTimeBlock: 12:15–12:45 within 12:00:01–13:00:01.
    const [booked] = await testDb
      .select({
        shiftId: assignment.shiftId,
        requirementId: assignment.shiftRequirementId,
      })
      .from(assignment)
      .where(eq(assignment.id, assignmentIds.cancelledAfter));
    await testDb
      .update(shift)
      .set({
        startTime: new Date('2026-09-15T12:15:00Z'),
        endTime: new Date('2026-09-15T12:45:00Z'),
      })
      .where(eq(shift.id, booked?.shiftId ?? ''));
    const door = await buildSector({
      db: testDb,
      churchId: fixture.churchB.id,
      ministryId: fixture.ministryInB,
      name: 'Main <door>',
    });
    await testDb
      .update(shiftRequirement)
      .set({ sectorId: door.id })
      .where(eq(shiftRequirement.id, booked?.requirementId ?? ''));

    const withdrawn = await endTransferred();

    expect(withdrawn[0]?.assignments).toEqual([
      {
        startsAt: fromDate({ date: new Date('2026-09-15T12:15:00Z') }),
        endsAt: fromDate({ date: new Date('2026-09-15T12:45:00Z') }),
        eventTitle: 'Transfer Sunday',
        roleName: expect.stringContaining('Greeter'),
        sectorName: 'Main <door>',
      },
    ]);
  });
});
