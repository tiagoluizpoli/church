import { randomUUID } from 'node:crypto';
import { assignment, shiftRequirement } from '@church/db';
import { fromDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { ShiftRequirementId } from '@/modules/scheduling/domain/branded-ids/shift-requirement-id';
import { DrizzleAssignmentRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment.repository';
import { buildUser } from '@/seeds/builders/identity';
import { buildRole } from '@/seeds/builders/ministry';
import { buildAssignment, buildShift } from '@/seeds/builders/scheduling';
import { buildVolunteer } from '@/seeds/builders/volunteer';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { seedRequirement } from '@/tests/test-support/scheduling-schedule.helpers';

async function seedEventGraph(churchId: string, ministryId: string) {
  const cycle = await createSchedulingPhase3Cycle({
    churchId,
    name: `Cycle-${Math.random().toString(36).slice(2, 8)}`,
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-09-01T00:00:00.000Z'),
  });
  return createSchedulingPhase3EventGraph({
    churchId,
    cycleId: cycle.id,
    ministryId,
    title: 'Sunday Service',
    start: new Date('2026-08-02T09:00:00.000Z'),
    end: new Date('2026-08-02T11:00:00.000Z'),
    status: 'scheduled',
  });
}

describe('DrizzleAssignmentRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('create() throws when neither shiftId nor eventTimeBlockId is provided', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    await expect(
      repo.create({
        churchId: churchId,
        input: {
          volunteerId: VolunteerId.from(seed.adminVolunteerId),
          shiftRequirementId: ShiftRequirementId.from({
            raw: '88888888-8888-8888-8888-888888888888',
          }),
        },
      }),
    ).rejects.toThrow(
      'Assignment creation requires either shiftId or eventTimeBlockId',
    );
  });

  it('create() throws NotFoundError when the eventTimeBlockId has no shift, and resolves via a real shiftId', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const roleRow = await buildRole({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Usher',
    });

    // No shift exists for this event time block yet.
    await expect(
      repo.create({
        churchId: churchId,
        input: {
          eventTimeBlockId: EventTimeBlockId.from(graph.eventTimeBlock.id),
          volunteerId: VolunteerId.from(seed.adminVolunteerId),
          shiftRequirementId: ShiftRequirementId.from({
            raw: '88888888-8888-8888-8888-888888888888',
          }),
        },
      }),
    ).rejects.toThrow('Shift requirement not found');

    const shiftRow = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });

    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shiftRow.id,
      roleId: roleRow.id,
      peopleNeeded: 1,
    });
    const createdViaShiftId = await repo.create({
      churchId: churchId,
      input: {
        shiftId: ShiftId.from(shiftRow.id),
        volunteerId: VolunteerId.from(seed.adminVolunteerId),
        shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
      },
    });
    expect(createdViaShiftId.shiftId).toBe(shiftRow.id);
    expect(createdViaShiftId.participationId).toBe(graph.participation.id);
    const retrieved = await repo.getById({
      churchId,
      assignmentId: createdViaShiftId.id,
    });
    expect(retrieved.shiftRequirementId).toBe(requirement.id);
    expect(retrieved.roleId).toBe(roleRow.id);
    await expect(
      repo.create({
        churchId,
        input: {
          shiftId: ShiftId.from(shiftRow.id),
          volunteerId: VolunteerId.from(seed.adminVolunteerId),
          shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
        },
      }),
    ).rejects.toMatchObject({
      cause: {
        code: '23505',
        constraint: 'assignment_shift_volunteer_idx',
      },
    });
    await repo.updateStatus({
      churchId,
      assignmentId: createdViaShiftId.id,
      input: { status: 'cancelled' },
    });
    await expect(
      repo.create({
        churchId,
        input: {
          shiftId: ShiftId.from(shiftRow.id),
          volunteerId: VolunteerId.from(seed.adminVolunteerId),
          shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
        },
      }),
    ).resolves.toMatchObject({ shiftId: shiftRow.id });

    await schedulingTestDb
      .delete(shiftRequirement)
      .where(eq(shiftRequirement.id, requirement.id));
    await expect(
      repo.getById({ churchId, assignmentId: createdViaShiftId.id }),
    ).rejects.toThrow('Assignment not found');
  });

  it('binds the explicit requirement when two Shifts share one event time block', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const role = await buildRole({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Usher',
    });
    const shiftInput = {
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    };
    await buildShift(shiftInput);
    const targetShift = await buildShift(shiftInput);
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: targetShift.id,
      roleId: role.id,
      peopleNeeded: 1,
    });
    const created = await repo.create({
      churchId: ChurchId.from(seed.churchAId),
      input: {
        eventTimeBlockId: EventTimeBlockId.from(graph.eventTimeBlock.id),
        volunteerId: VolunteerId.from(seed.adminVolunteerId),
        shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
      },
    });
    expect(created.shiftId).toBe(targetShift.id);
    expect(created.participationId).toBe(graph.participation.id);
    expect(created.roleId).toBe(role.id);
    expect(created.shiftRequirementId).toBe(requirement.id);
  });

  it('findByEventTimeBlockAndVolunteer returns null when there is no match', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);

    const found = await repo.findByEventTimeBlockAndVolunteer({
      churchId,
      eventTimeBlockId: EventTimeBlockId.from(graph.eventTimeBlock.id),
      volunteerId: VolunteerId.from(seed.adminVolunteerId),
    });
    expect(found).toBeNull();
  });

  it('listByVolunteers returns [] for an empty id list without querying', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const result = await repo.listByVolunteers({
      churchId: ChurchId.from(seed.churchAId),
      volunteerIds: [],
    });
    expect(result).toEqual([]);
  });

  it('updateStatus defaults a missing reason to null', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const roleRow = await buildRole({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Usher',
    });

    const shiftRow = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });

    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shiftRow.id,
      roleId: roleRow.id,
      peopleNeeded: 1,
    });
    const created = await repo.create({
      churchId: churchId,
      input: {
        shiftId: ShiftId.from(shiftRow.id),
        volunteerId: VolunteerId.from(seed.adminVolunteerId),
        shiftRequirementId: ShiftRequirementId.from({ raw: requirement.id }),
      },
    });

    await repo.updateStatus({
      churchId,
      assignmentId: created.id,
      input: { status: 'cancelled' },
    });
    const updated = await repo.getById({ churchId, assignmentId: created.id });
    expect(updated.status).toBe('cancelled');
    expect(updated.reason).toBeUndefined();
  });

  it('deleteByEvent is a no-op when the event has no assignments', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);

    await expect(
      repo.deleteByEvent({ churchId, eventId: EventId.from(graph.event.id) }),
    ).resolves.toBeUndefined();
  });

  it("listMoveScopeAssignments returns the scope's active Assignments only", async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const shiftRow = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });
    const roleRow = await buildRole({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Greeter',
    });
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shiftRow.id,
      roleId: roleRow.id,
      peopleNeeded: 2,
    });
    const user = await buildUser({
      db: schedulingTestDb,
      id: 'user-gone',
      name: 'Gone',
      email: 'gone@test.com',
    });
    const gone = await buildVolunteer({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      userId: user.id,
    });
    const [active] = await Promise.all(
      (
        [
          [seed.adminVolunteerId, 'pending'],
          [gone.id, 'cancelled'],
        ] as const
      ).map(([volunteerId, status]) =>
        buildAssignment({
          db: schedulingTestDb,
          churchId: seed.churchAId,
          participationId: graph.participation.id,
          shiftId: shiftRow.id,
          shiftRequirementId: requirement.id,
          volunteerId,
          roleId: roleRow.id,
          status,
        }),
      ),
    );

    const scope = await repo.listMoveScopeAssignments({
      churchId: ChurchId.from(seed.churchAId),
      eventId: EventId.from(graph.event.id),
    });

    expect(scope.map(({ assignmentId }) => assignmentId)).toEqual([active?.id]);
  });

  it('keeps a place whose Person deleted their account in the move and cancellation scopes, unnamed', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const repo = new DrizzleAssignmentRepository({ db: schedulingTestDb });
    const shiftRow = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });
    const roleRow = await buildRole({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      name: 'Greeter',
    });
    const requirement = await seedRequirement({
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      shiftId: shiftRow.id,
      roleId: roleRow.id,
      peopleNeeded: 2,
    });
    const user = await buildUser({
      db: schedulingTestDb,
      id: 'user-deleted',
      name: 'Deleted Later',
      email: 'deleted-later@test.com',
    });
    const deleted = await buildVolunteer({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      userId: user.id,
    });
    const [, theirs] = await Promise.all(
      [seed.adminVolunteerId, deleted.id].map((volunteerId) =>
        buildAssignment({
          db: schedulingTestDb,
          churchId: seed.churchAId,
          participationId: graph.participation.id,
          shiftId: shiftRow.id,
          shiftRequirementId: requirement.id,
          volunteerId,
          roleId: roleRow.id,
          status: 'pending',
        }),
      ),
    );
    const scopeInput = {
      churchId: ChurchId.from(seed.churchAId),
      eventId: EventId.from(graph.event.id),
    };
    const moveBefore = await repo.listMoveScopeAssignments(scopeInput);
    const cancelBefore =
      await repo.listCancellationScopeAssignments(scopeInput);

    await schedulingTestDb
      .update(assignment)
      .set({ volunteerId: null })
      .where(eq(assignment.id, theirs?.id ?? ''));
    const moveAfter = await repo.listMoveScopeAssignments(scopeInput);
    const cancelAfter = await repo.listCancellationScopeAssignments(scopeInput);

    // The same places in the same order; the deleted account's names nobody.
    expect(moveBefore).toHaveLength(2);
    expect(moveAfter).toEqual(
      moveBefore.map((row) =>
        row.assignmentId === theirs?.id
          ? { ...row, volunteerId: null, volunteerName: null }
          : row,
      ),
    );
    expect(cancelBefore).toHaveLength(2);
    expect(cancelAfter).toEqual(
      cancelBefore.map((row) =>
        row.assignmentId === theirs?.id
          ? { ...row, volunteerId: null, userId: null }
          : row,
      ),
    );
  });

  it('lists people placed at the same moment by placement time, then name', async () => {
    const seed = await seedSchedulingPhase3Base();
    const graph = await seedEventGraph(seed.churchAId, seed.ministryAId);
    const churchId = ChurchId.from(seed.churchAId);
    const role = await buildRole({
      db: schedulingTestDb,
      churchId,
      ministryId: seed.ministryAId,
      name: 'Usher',
    });
    const shift = await buildShift({
      db: schedulingTestDb,
      churchId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
    });
    const requirement = await seedRequirement({
      churchId,
      participationId: graph.participation.id,
      shiftId: shift.id,
      roleId: role.id,
      peopleNeeded: 5,
    });
    // Ids run against the expected order, so an id-only tie break fails.
    const rows = [
      { name: 'Zoe', id: '1', at: '10:00' },
      { name: 'Carla', id: '2', at: '10:00' },
      { name: 'Bruno', id: '3', at: '10:00' },
      { name: 'Alice', id: '4', at: '11:00' },
    ];
    for (const { name, id, at } of rows) {
      const account = await buildUser({
        db: schedulingTestDb,
        id: randomUUID(),
        name,
        email: `${name}-order@test.com`,
      });
      const person = await buildVolunteer({
        db: schedulingTestDb,
        churchId,
        userId: account.id,
      });
      const booked = await buildAssignment({
        db: schedulingTestDb,
        id: `00000000-0000-4000-8000-00000000000${id}`,
        churchId,
        participationId: graph.participation.id,
        shiftId: shift.id,
        volunteerId: person.id,
        roleId: role.id,
        shiftRequirementId: requirement.id,
        status: 'pending',
      });
      await schedulingTestDb
        .update(assignment)
        .set({ assignedAt: new Date(`2026-07-01T${at}:00.000Z`) })
        .where(eq(assignment.id, booked.id));
    }

    const listed = await new DrizzleAssignmentRepository({
      db: schedulingTestDb,
    }).listByShift({ churchId, shiftId: ShiftId.from(shift.id) });

    expect(listed.map(({ id }) => id.slice(-1))).toEqual(['3', '2', '1', '4']);
  });
});
