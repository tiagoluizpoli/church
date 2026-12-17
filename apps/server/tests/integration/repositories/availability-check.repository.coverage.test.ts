import { eventTimeBlock } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { AvailabilityCheckId } from '@/modules/scheduling/domain/branded-ids/availability-check-id';
import { DrizzleAvailabilityCheckRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-availability-check.repository';
import { buildShift } from '@/seeds/builders/scheduling';
import { buildAvailabilityCheck } from '@/seeds/builders/unavailable-shift';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzleAvailabilityCheckRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('getCheckContext throws NotFoundError when the check does not exist', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    });

    await expect(
      repo.getCheckContext({
        churchId: ChurchId.from(seed.churchAId),
        checkId: AvailabilityCheckId.from(
          '99999999-9999-4999-8999-999999999999',
        ),
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('listMinistryLeaderVolunteerIds returns [] without querying when ministryIds is empty', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    });

    const result = await repo.listMinistryLeaderVolunteerIds({
      churchId: ChurchId.from(seed.churchAId),
      ministryIds: [],
    });
    expect(result).toEqual([]);
  });

  it('filters and orders check shifts, stores confirmation, and isolates churches', async () => {
    const { ministryMembership } = await import('@church/db');
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: `Cycle-${Math.random().toString(36).slice(2, 8)}`,
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T00:00:00.000Z'),
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Sunday Service',
      start: new Date('2026-08-02T09:00:00.000Z'),
      end: new Date('2026-08-02T11:00:00.000Z'),
      status: 'scheduled',
    });

    const shiftRow = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: graph.eventTimeBlock.startTime }),
      end: fromDate({ date: graph.eventTimeBlock.endTime }),
      label: null,
    });

    const [membership] = await schedulingTestDb
      .select()
      .from(ministryMembership)
      .where(eq(ministryMembership.volunteerId, seed.adminVolunteerId))
      .limit(1);
    if (!membership) throw new Error('ministry volunteer seed missing');

    const checkRow = await buildAvailabilityCheck({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryMembershipId: membership.id,
    });

    const otherCycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'Other cycle',
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2026-09-30T00:00:00.000Z'),
    });
    const otherGraph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: otherCycle.id,
      ministryId: seed.ministryAId,
      title: 'Other cycle service',
      start: new Date('2026-09-02T09:00:00.000Z'),
      end: new Date('2026-09-02T11:00:00.000Z'),
      status: 'scheduled',
    });
    await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: otherGraph.participation.id,
      eventTimeBlockId: otherGraph.eventTimeBlock.id,
      start: fromDate({ date: otherGraph.eventTimeBlock.startTime }),
      end: fromDate({ date: otherGraph.eventTimeBlock.endTime }),
    });
    const laterShift = await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: new Date('2026-08-02T10:00:00.000Z') }),
      end: fromDate({ date: new Date('2026-08-02T11:00:00.000Z') }),
      label: 'Later',
    });
    // Cancelled work never reaches the check: a cancelled Event, a cancelled block.
    for (const [day, cancel] of [
      ['2026-08-09', 'event'],
      ['2026-08-16', 'block'],
    ] as const) {
      const cancelledGraph = await createSchedulingPhase3EventGraph({
        churchId: seed.churchAId,
        cycleId: cycle.id,
        ministryId: seed.ministryAId,
        title: `Cancelled ${cancel}`,
        start: new Date(`${day}T09:00:00.000Z`),
        end: new Date(`${day}T11:00:00.000Z`),
        status: cancel === 'event' ? 'cancelled' : 'scheduled',
      });
      if (cancel === 'block') {
        await schedulingTestDb
          .update(eventTimeBlock)
          .set({ status: 'cancelled' })
          .where(eq(eventTimeBlock.id, cancelledGraph.eventTimeBlock.id));
      }
      await buildShift({
        db: schedulingTestDb,
        churchId: seed.churchAId,
        participationId: cancelledGraph.participation.id,
        eventTimeBlockId: cancelledGraph.eventTimeBlock.id,
        start: fromDate({ date: cancelledGraph.eventTimeBlock.startTime }),
        end: fromDate({ date: cancelledGraph.eventTimeBlock.endTime }),
      });
    }
    const repo = new DrizzleAvailabilityCheckRepository({
      db: schedulingTestDb,
    });
    const rows = await repo.listCheckShifts({
      churchId: ChurchId.from(seed.churchAId),
      checkId: AvailabilityCheckId.from(checkRow.id),
    });

    expect(rows.map((row) => row.shiftId)).toEqual([
      shiftRow.id,
      laterShift.id,
    ]);
    expect(rows[0]?.label).toBeUndefined();
    expect(
      await repo.listCheckShifts({
        churchId: ChurchId.from(seed.churchBId),
        checkId: AvailabilityCheckId.from(checkRow.id),
      }),
    ).toEqual([]);
    const confirmedAt = new Date('2026-08-01T12:00:00.000Z');
    await repo.confirm({
      churchId: ChurchId.from(seed.churchAId),
      checkId: AvailabilityCheckId.from(checkRow.id),
      confirmedAt,
    });
    const context = await repo.getCheckContext({
      churchId: ChurchId.from(seed.churchAId),
      checkId: AvailabilityCheckId.from(checkRow.id),
    });
    expect(context.check.state).toBe('confirmed');
    expect(context.check.confirmedAt).toBe(fromDate({ date: confirmedAt }));
    await expect(
      repo.getCheckContext({
        churchId: ChurchId.from(seed.churchBId),
        checkId: AvailabilityCheckId.from(checkRow.id),
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
