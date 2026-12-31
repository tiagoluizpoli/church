import { assignment, shift, shiftRequirement } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { buildSector } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import {
  type ScheduleAssignmentIds,
  seedChurchBSchedule,
} from '@/tests/test-support/transfer-schedule';

const COMMIT = new Date('2026-09-15T12:00:00.000Z');
const CORRELATION_ID = 'transfer-corr-0001';

const unitOfWork = new DrizzleUnitOfWork({ db: testDb });

let fixture: TwoChurchIdentityFixture;
let assignmentIds: ScheduleAssignmentIds;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  const schedule = await seedChurchBSchedule({ fixture, commit: COMMIT });
  assignmentIds = schedule.assignmentIds;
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
