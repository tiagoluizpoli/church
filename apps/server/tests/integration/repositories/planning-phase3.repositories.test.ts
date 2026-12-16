import { parseCalendarDay } from '@lunalabs/time';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleMinistryParticipationRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-ministry-participation.repository';
import {
  createSchedulingPhase3Cycle,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('Phase 3 planning repositories', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('round-trips cycles and filters them by church and state', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repository = new DrizzleCycleRepository({
      db: schedulingTestDb,
    });

    const created = await repository.create({
      churchId: ChurchId.from(seed.churchAId),
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });

    await repository.create({
      churchId: ChurchId.from(seed.churchBId),
      name: 'Other Church',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
      state: 'sent',
    });

    await repository.updateState({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: created.id,
      state: 'sent',
    });

    const found = await repository.getById({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: created.id,
    });
    const listed = await repository.list({
      churchId: ChurchId.from(seed.churchAId),
      states: ['sent'],
    });

    expect(found.name).toBe('August 2026');
    expect(found.state).toBe('sent');
    expect(listed).toHaveLength(1);
    expect(listed[0]?.churchId).toBe(seed.churchAId);
  });

  it('resolves elapsed cycles to Past and counts states per church only', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repository = new DrizzleCycleRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);
    const elapsed = await repository.create({
      churchId,
      name: 'July 2026',
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2026-07-31T00:00:00.000Z'),
      state: 'sent',
    });
    const lastDayToday = await repository.create({
      churchId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T00:00:00.000Z'),
    });
    const otherChurchElapsed = await repository.create({
      churchId: ChurchId.from(seed.churchBId),
      name: 'Other Church',
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2026-07-31T00:00:00.000Z'),
    });

    await repository.resolveElapsed({
      churchId,
      today: parseCalendarDay({ value: '2026-08-31' }),
    });

    expect(
      (await repository.getById({ churchId, cycleId: elapsed.id })).state,
    ).toBe('past');
    expect(
      (await repository.getById({ churchId, cycleId: lastDayToday.id })).state,
    ).toBe('draft');
    expect(
      (
        await repository.getById({
          churchId: ChurchId.from(seed.churchBId),
          cycleId: otherChurchElapsed.id,
        })
      ).state,
    ).toBe('draft');
    expect(await repository.countByState({ churchId })).toEqual({
      draft: 1,
      sent: 0,
      past: 1,
    });
  });

  it('detects overlapping cycles per church only', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repository = new DrizzleCycleRepository({
      db: schedulingTestDb,
    });

    await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });

    const overlaps = await repository.findOverlapping({
      churchId: ChurchId.from(seed.churchAId),
      startDate: new Date('2026-08-15T00:00:00.000Z'),
      endDate: new Date('2026-09-15T00:00:00.000Z'),
    });
    const otherChurchOverlaps = await repository.findOverlapping({
      churchId: ChurchId.from(seed.churchBId),
      startDate: new Date('2026-08-15T00:00:00.000Z'),
      endDate: new Date('2026-09-15T00:00:00.000Z'),
    });

    expect(overlaps).toHaveLength(1);
    expect(otherChurchOverlaps).toHaveLength(0);
  });

  it('treats cycle ranges as inclusive: a shared day overlaps, the next day does not', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repository = new DrizzleCycleRepository({
      db: schedulingTestDb,
    });
    const churchId = ChurchId.from(seed.churchAId);

    await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T00:00:00.000Z'),
    });

    const startsOnExistingEnd = await repository.findOverlapping({
      churchId,
      startDate: new Date('2026-08-31T00:00:00.000Z'),
      endDate: new Date('2026-09-30T00:00:00.000Z'),
    });
    const endsOnExistingStart = await repository.findOverlapping({
      churchId,
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2026-08-01T00:00:00.000Z'),
    });
    const startsTheNextDay = await repository.findOverlapping({
      churchId,
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2026-09-30T00:00:00.000Z'),
    });
    const endsTheDayBefore = await repository.findOverlapping({
      churchId,
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2026-07-31T00:00:00.000Z'),
    });

    expect(startsOnExistingEnd.map((cycle) => cycle.name)).toEqual([
      'August 2026',
    ]);
    expect(endsOnExistingStart.map((cycle) => cycle.name)).toEqual([
      'August 2026',
    ]);
    expect(startsTheNextDay).toEqual([]);
    expect(endsTheDayBefore).toEqual([]);
  });

  it('round-trips templates with ordered blocks and deletes them cleanly', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repository = new DrizzleEventTemplateRepository({
      db: schedulingTestDb,
    });

    const created = await repository.create({
      churchId: ChurchId.from(seed.churchAId),
      name: 'Sunday Service',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Message',
          startTime: '10:00:00',
          endTime: '11:00:00',
          order: 2,
        },
        {
          label: 'Welcome',
          startTime: '09:00:00',
          endTime: '09:30:00',
          order: 1,
        },
      ],
    });

    const updated = await repository.update({
      churchId: ChurchId.from(seed.churchAId),
      templateId: created.id,
      name: 'Sunday Gathering',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Welcome',
          startTime: '09:00:00',
          endTime: '09:30:00',
          order: 0,
        },
      ],
    });
    const listed = await repository.list({
      churchId: ChurchId.from(seed.churchAId),
    });

    expect(created.blocks.map((block) => block.order)).toEqual([1, 2]);
    expect(updated.name).toBe('Sunday Gathering');
    expect(updated.blocks).toHaveLength(1);
    expect(listed).toHaveLength(1);

    await repository.delete({
      churchId: ChurchId.from(seed.churchAId),
      templateId: created.id,
    });

    expect(
      await repository.list({
        churchId: ChurchId.from(seed.churchAId),
      }),
    ).toHaveLength(0);
  });

  it('creates events, seeds participations, maps nullable fields to undefined, and returns event time blocks by cycle', async () => {
    const seed = await seedSchedulingPhase3Base();
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    const repository = new DrizzlePlanningEventRepository({
      db: schedulingTestDb,
    });

    const createdEvent = await repository.createEvent({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
      title: 'Prayer Night',
      start: new Date('2026-08-05T22:00:00.000Z'),
      end: new Date('2026-08-06T00:00:00.000Z'),
      status: 'draft',
    });

    await new DrizzleMinistryParticipationRepository({
      db: schedulingTestDb,
    }).seedParticipations({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: createdEvent.cycleId,
      eventId: createdEvent.id,
    });

    await repository.createEventTimeBlock({
      churchId: ChurchId.from(seed.churchAId),
      eventId: createdEvent.id,
      startTime: new Date('2026-08-05T22:00:00.000Z'),
      endTime: new Date('2026-08-05T23:00:00.000Z'),
      label: 'Opening',
    });

    const events = await repository.listCycleEvents({
      churchId: ChurchId.from(seed.churchAId),
      cycleId: CycleId.from(cycle.id),
    });

    expect(events).toHaveLength(1);
    expect(events[0]?.event.sourceTemplateId).toBeUndefined();
    expect(
      events[0]?.eventTimeBlocks[0]?.sourceTemplateTimeBlockId,
    ).toBeUndefined();
    expect(events[0]?.eventTimeBlocks[0]?.label).toBe('Opening');
  });
});
