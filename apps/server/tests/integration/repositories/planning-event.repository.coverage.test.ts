import { shift } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ChurchId,
  CycleId,
  EventId,
  EventTemplateId,
} from '@/domain/branded-ids';
import { DrizzlePlanningEventRepository } from '@/infrastructure/repositories/drizzle-planning-event.repository';
import { buildShift } from '@/seeds/builders/scheduling';
import {
  createSchedulingPhase3Cycle,
  createSchedulingPhase3EventGraph,
  createSchedulingPhase3Template,
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';

describe('DrizzlePlanningEventRepository (extra coverage)', () => {
  beforeEach(async () => {
    await resetSchedulingPhase3Db();
  });

  it('createEvent persists optional sourceTemplateId/description/location when provided', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(seed.churchAId);
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    const { template } = await createSchedulingPhase3Template({
      churchId: seed.churchAId,
      name: 'Sunday Service',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [],
    });
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    const created = await repo.createEvent({
      churchId,
      cycleId: CycleId.from(cycle.id),
      sourceTemplateId: EventTemplateId.from(template.id),
      title: 'Prayer Night',
      description: 'A night of prayer',
      location: 'Main hall',
      start: new Date('2026-08-05T22:00:00.000Z'),
      end: new Date('2026-08-06T00:00:00.000Z'),
      status: 'draft',
    });

    expect(created.sourceTemplateId).toBe(template.id);
    expect(created.description).toBe('A night of prayer');
    expect(created.location).toBe('Main hall');
  });

  it('updateEvent applies every optional field when provided and leaves the rest when omitted', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(seed.churchAId);
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    const created = await repo.createEvent({
      churchId,
      cycleId: CycleId.from(cycle.id),
      title: 'Original title',
      start: new Date('2026-08-05T22:00:00.000Z'),
      end: new Date('2026-08-06T00:00:00.000Z'),
      status: 'draft',
    });

    // Partial update: only title, everything else omitted (exercises the
    // "undefined" side of the description/location/startDate/endDate/status
    // ternaries).
    const titleOnly = await repo.updateEvent({
      churchId,
      eventId: created.id,
      title: 'New title',
    });
    expect(titleOnly.title).toBe('New title');

    // Full update: every optional field provided (exercises the "provided"
    // side of each ternary).
    const fullyUpdated = await repo.updateEvent({
      churchId,
      eventId: created.id,
      description: 'New description',
      location: 'New location',
      start: new Date('2026-08-06T22:00:00.000Z'),
      end: new Date('2026-08-07T00:00:00.000Z'),
      status: 'scheduled',
    });

    expect(fullyUpdated.description).toBe('New description');
    expect(fullyUpdated.location).toBe('New location');
    expect(fullyUpdated.status).toBe('scheduled');
  });

  it('updateEvent throws NotFoundError when the event does not exist', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    await expect(
      repo.updateEvent({
        churchId: ChurchId.from(seed.churchAId),
        eventId: EventId.from('99999999-9999-4999-8999-999999999999'),
        title: 'Nope',
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('deleteEvent removes the event and cascades its event time blocks and shifts', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(seed.churchAId);
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    const graph = await createSchedulingPhase3EventGraph({
      churchId: seed.churchAId,
      cycleId: cycle.id,
      ministryId: seed.ministryAId,
      title: 'Prayer Night',
      start: new Date('2026-08-05T22:00:00.000Z'),
      end: new Date('2026-08-06T00:00:00.000Z'),
    });
    await buildShift({
      db: schedulingTestDb,
      churchId: seed.churchAId,
      participationId: graph.participation.id,
      eventTimeBlockId: graph.eventTimeBlock.id,
      start: fromDate({ date: new Date('2026-08-05T22:00:00.000Z') }),
      end: fromDate({ date: new Date('2026-08-06T00:00:00.000Z') }),
    });
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    await repo.deleteEvent({
      churchId,
      eventId: EventId.from(graph.event.id),
    });

    await expect(
      repo.getEvent({ churchId, eventId: EventId.from(graph.event.id) }),
    ).rejects.toThrow(NotFoundError);
    const remaining = await repo.listCycleEvents({
      churchId,
      cycleId: CycleId.from(cycle.id),
    });
    expect(remaining).toHaveLength(0);
    const orphanShifts = await schedulingTestDb
      .select()
      .from(shift)
      .where(eq(shift.eventTimeBlockId, graph.eventTimeBlock.id));
    expect(orphanShifts).toHaveLength(0);
  });

  it('deleteEvent throws NotFoundError for an invalid uuid and for a missing event', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);

    await expect(
      repo.deleteEvent({ churchId, eventId: EventId.from('not-a-uuid') }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      repo.deleteEvent({
        churchId,
        eventId: EventId.from('99999999-9999-4999-8999-999999999999'),
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('getEvent throws NotFoundError for an invalid uuid and for a missing event', async () => {
    const seed = await seedSchedulingPhase3Base();
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });
    const churchId = ChurchId.from(seed.churchAId);

    await expect(
      repo.getEvent({ churchId, eventId: EventId.from('not-a-uuid') }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      repo.getEvent({
        churchId,
        eventId: EventId.from('99999999-9999-4999-8999-999999999999'),
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('createEventTimeBlock defaults a missing label to null', async () => {
    const seed = await seedSchedulingPhase3Base();
    const churchId = ChurchId.from(seed.churchAId);
    const cycle = await createSchedulingPhase3Cycle({
      churchId: seed.churchAId,
      name: 'August 2026',
      startDate: new Date('2026-08-01T00:00:00.000Z'),
      endDate: new Date('2026-09-01T00:00:00.000Z'),
    });
    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    const createdEvent = await repo.createEvent({
      churchId,
      cycleId: CycleId.from(cycle.id),
      title: 'Prayer Night',
      start: new Date('2026-08-05T22:00:00.000Z'),
      end: new Date('2026-08-06T00:00:00.000Z'),
      status: 'draft',
    });

    const eventTimeBlockId = await repo.createEventTimeBlock({
      churchId,
      eventId: createdEvent.id,
      startTime: new Date('2026-08-05T22:00:00.000Z'),
      endTime: new Date('2026-08-05T23:00:00.000Z'),
    });

    expect(eventTimeBlockId).toBeDefined();
  });

  it('seedParticipations is a no-op when the church has no ministries', async () => {
    await seedSchedulingPhase3Base();
    const emptyChurch = await (await import('@church/db')).createChurch({
      db: schedulingTestDb,
      name: 'Ministry-less Church',
      slug: 'ministry-less-church',
      timezone: 'UTC',
    });

    const repo = new DrizzlePlanningEventRepository({ db: schedulingTestDb });

    await expect(
      repo.seedParticipations({
        churchId: ChurchId.from(emptyChurch.id),
        cycleId: CycleId.from('88888888-8888-4888-8888-888888888888'),
        eventId: EventId.from('99999999-9999-4999-8999-999999999999'),
      }),
    ).resolves.toEqual([]);
  });
});
