import { assignment, assignmentAudit, eventTimeBlock } from '@church/db';
import { fromDate, resetClock, setTestClock } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { DrizzleAssignmentAuditRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-assignment-audit.repository';
import { buildRole } from '@/seeds/builders/ministry';
import { buildAssignment, buildShift } from '@/seeds/builders/scheduling';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { seedRequirement } from '@/tests/test-support/scheduling-schedule.helpers';

async function seedAssignment(input: {
  churchId: string;
  ministryId: string;
  volunteerId: string;
  label?: string | null;
}) {
  const cycle = await createSchedulingPhase3Cycle({
    churchId: input.churchId,
    name: `Cycle-${Math.random().toString(36).slice(2, 8)}`,
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-09-01T00:00:00.000Z'),
  });
  const graph = await createSchedulingPhase3EventGraph({
    churchId: input.churchId,
    cycleId: cycle.id,
    ministryId: input.ministryId,
    title: 'Sunday Service',
    start: new Date('2026-08-02T09:00:00.000Z'),
    end: new Date('2026-08-02T11:00:00.000Z'),
    status: 'scheduled',
  });

  const shiftRow = await buildShift({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: graph.participation.id,
    eventTimeBlockId: graph.eventTimeBlock.id,
    start: fromDate({ date: graph.eventTimeBlock.startTime }),
    end: fromDate({ date: graph.eventTimeBlock.endTime }),
    label: input.label === undefined ? 'Whole event time block' : input.label,
  });

  const roleRow = await buildRole({
    db: schedulingTestDb,
    churchId: input.churchId,
    ministryId: input.ministryId,
    name: 'Usher',
  });

  const requirement = await seedRequirement({
    churchId: input.churchId,
    participationId: graph.participation.id,
    shiftId: shiftRow.id,
    roleId: roleRow.id,
    peopleNeeded: 1,
  });
  const assignmentRow = await buildAssignment({
    db: schedulingTestDb,
    churchId: input.churchId,
    participationId: graph.participation.id,
    shiftId: shiftRow.id,
    shiftRequirementId: requirement.id,
    volunteerId: input.volunteerId,
    roleId: roleRow.id,
    status: 'pending',
  });

  return {
    event: graph.event,
    eventTimeBlock: graph.eventTimeBlock,
    shift: shiftRow,
    assignment: assignmentRow,
  };
}

describe('DrizzleAssignmentAuditRepository (extra coverage)', () => {
  afterEach(() => {
    resetClock();
  });

  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('create maps event_published to status_change, keeps event_cancelled distinct and defaults reason to null', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { assignment: assignmentRow } = await seedAssignment({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
    });
    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const assignmentId = AssignmentId.from(assignmentRow.id);
    const actorId = UserId.from(seed.adminUserId);

    const published = await repo.create({
      churchId,
      input: {
        assignmentId,
        actorId,
        action: 'event_published',
      },
    });
    expect(published.action).toBe('status_change');
    expect(published.reason).toBeUndefined();

    const cancelled = await repo.create({
      churchId,
      input: {
        assignmentId,
        actorId,
        action: 'event_cancelled',
      },
    });
    expect(cancelled.action).toBe('event_cancelled');

    const created = await repo.create({
      churchId,
      input: {
        assignmentId,
        actorId,
        action: 'created',
        reason: 'initial assignment',
      },
    });
    expect(created.action).toBe('created');
    expect(created.reason).toBe('initial assignment');
  });

  it('listByChurch and listByActor both order desc by timestamp', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { assignment: assignmentRow } = await seedAssignment({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
    });
    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const assignmentId = AssignmentId.from(assignmentRow.id);
    const actorId = UserId.from(seed.adminUserId);

    // Pin distinct instants: back-to-back real-clock writes can tie on the
    // millisecond, and a tie makes the desc order undefined.
    setTestClock({
      instant: fromDate({ date: new Date('2026-08-01T00:00:00.000Z') }),
    });
    await repo.create({
      churchId,
      input: { assignmentId, actorId, action: 'created' },
    });
    setTestClock({
      instant: fromDate({ date: new Date('2026-08-01T00:00:01.000Z') }),
    });
    await repo.create({
      churchId,
      input: {
        assignmentId,
        actorId,
        action: 'status_change',
      },
    });

    const byChurch = await repo.listByChurch({ churchId });
    expect(byChurch.map((audit) => audit.action)).toEqual([
      'status_change',
      'created',
    ]);

    const byActor = await repo.listByActor({ churchId, actorId });
    expect(byActor.map((audit) => audit.action)).toEqual([
      'status_change',
      'created',
    ]);

    const otherChurchAudits = await repo.listByChurch({
      churchId: ChurchId.from(seed.churchBId),
    });
    expect(otherChurchAudits).toEqual([]);
  });

  it('listByEvent returns enriched entries joined across assignment/shift/event time block/role/volunteer/actor, falling back to event time block start time when the event time block has no label', async () => {
    const seed = await seedSchedulingPhase3Base();
    const {
      event,
      eventTimeBlock: auditedEventTimeBlock,
      assignment: assignmentRow,
    } = await seedAssignment({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
    });
    // Null out the event time block's label to exercise the ISO-start-time fallback.
    await schedulingTestDb
      .update(eventTimeBlock)
      .set({ label: null })
      .where(eq(eventTimeBlock.eventId, event.id));

    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const assignmentId = AssignmentId.from(assignmentRow.id);
    const actorId = UserId.from(seed.adminUserId);

    await repo.create({
      churchId,
      input: {
        assignmentId,
        actorId,
        action: 'created',
        reason: 'assigned',
      },
    });

    const entries = await repo.listByEvent({
      churchId,
      eventId: EventId.from(event.id),
    });
    expect(entries).toHaveLength(1);
    const entry = entries[0];
    expect(entry?.action).toBe('created');
    expect(entry?.reason).toBe('assigned');
    expect(entry?.volunteerId).toBe(seed.adminVolunteerId);
    expect(entry?.volunteerName).toBe('Scheduling Admin');
    expect(entry?.actorName).toBe('Scheduling Admin');
    // Event time block has no label, so eventTimeBlockLabel falls back to the ISO start time.
    expect(entry?.eventTimeBlockLabel).toBe(
      auditedEventTimeBlock.startTime.toISOString(),
    );
  });

  it('keeps the history of a place whose Volunteer and actor deleted their accounts, unnamed, in the same order', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { event, assignment: assignmentRow } = await seedAssignment({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
    });
    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const assignmentId = AssignmentId.from(assignmentRow.id);
    const actorId = UserId.from(seed.adminUserId);
    setTestClock({
      instant: fromDate({ date: new Date('2026-08-01T00:00:00.000Z') }),
    });
    await repo.create({
      churchId,
      input: { assignmentId, actorId, action: 'created' },
    });
    setTestClock({
      instant: fromDate({ date: new Date('2026-08-01T00:00:01.000Z') }),
    });
    await repo.create({
      churchId,
      input: { assignmentId, actorId, action: 'status_change' },
    });
    const byEvent = { churchId, eventId: EventId.from(event.id) };
    const byCycle = {
      churchId,
      cycleId: CycleId.from(event.cycleId as string),
      ministryId: MinistryId.from(seed.ministryAId),
    };
    const eventBefore = await repo.listByEvent(byEvent);
    const cycleBefore = (await repo.listByCycle(byCycle)).map((audit) => [
      audit.id,
      audit.action,
    ]);

    await schedulingTestDb
      .update(assignment)
      .set({ volunteerId: null })
      .where(eq(assignment.id, assignmentRow.id));
    await schedulingTestDb
      .update(assignmentAudit)
      .set({ actorId: null })
      .where(eq(assignmentAudit.assignmentId, assignmentRow.id));
    const cycleAfter = await repo.listByCycle(byCycle);

    expect(eventBefore).toHaveLength(2);
    expect(await repo.listByEvent(byEvent)).toEqual(
      eventBefore.map((entry) => ({
        ...entry,
        volunteerId: null,
        volunteerName: null,
        actorId: null,
        actorName: null,
      })),
    );
    expect(cycleAfter.map((audit) => [audit.id, audit.action])).toEqual(
      cycleBefore,
    );
    expect(cycleAfter.map((audit) => audit.actorId)).toEqual([null, null]);
  });

  it('listByEvent defaults a missing reason to null', async () => {
    const seed = await seedSchedulingPhase3Base();
    const { event, assignment: assignmentRow } = await seedAssignment({
      churchId: seed.churchAId,
      ministryId: seed.ministryAId,
      volunteerId: seed.adminVolunteerId,
    });
    const repo = new DrizzleAssignmentAuditRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const assignmentId = AssignmentId.from(assignmentRow.id);
    const actorId = UserId.from(seed.adminUserId);

    // No `reason` passed in.
    await repo.create({
      churchId,
      input: { assignmentId, actorId, action: 'created' },
    });

    const entries = await repo.listByEvent({
      churchId,
      eventId: EventId.from(event.id),
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.reason).toBeNull();
  });
});
