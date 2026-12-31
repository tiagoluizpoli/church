import { fromDate, parseCalendarDay, parseInstant } from '@lunalabs/time';
import {
  buildAssignedShift,
  buildCycle,
  buildEvent,
  buildMinistryParticipation,
} from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import { testDb } from '@/tests/integration/repositories/setup';
import type { TwoChurchIdentityFixture } from '@/tests/test-support/identity-fixtures';

export interface ScheduleAssignmentIds {
  untouchedBefore: string;
  cancelledAfter: string;
  startedRunning: string;
  alreadyCancelled: string;
}

export interface SeedScheduleResult {
  cycleId: string;
  assignmentIds: ScheduleAssignmentIds;
  availabilityCheckId: string;
}

/**
 * Church B schedule for `dualMemberAB`: four assignments across four time
 * event time blocks, spanning the commit instant to the second.
 */
export async function seedChurchBSchedule({
  fixture,
  commit,
}: {
  fixture: TwoChurchIdentityFixture;
  commit: Date;
}): Promise<SeedScheduleResult> {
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
    { key: 'untouchedBefore', start: new Date(commit.getTime() - 1000) },
    { key: 'cancelledAfter', start: new Date(commit.getTime() + 1000) },
    {
      key: 'startedRunning',
      start: new Date('2026-09-15T11:00:00Z'),
    },
    { key: 'alreadyCancelled', start: new Date(commit.getTime() + 3_600_000) },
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
