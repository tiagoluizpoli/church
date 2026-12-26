import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, parseInstant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  CreateEventRepositoryInput,
  EventRepository,
  GetEventInput,
  UpdateEventRepositoryInput,
  UpdateEventStatusRepositoryInput,
} from '@/modules/core/domain/contracts/infrastructure/event.repository';
import {
  Event,
  type EventWithEventTimeBlocks,
} from '@/modules/core/domain/entities/event';
import { EventTimeBlock } from '@/modules/core/domain/entities/event-time-block';
import { runEventRepositoryContractTests } from '@/tests/modules/core/domain/contracts/infrastructure/event.contract-spec';

class MockEventRepository implements EventRepository {
  private events = new Map<string, Event>();
  private eventTimeBlocks = new Map<string, EventTimeBlock[]>();
  private idCounter = 1;

  constructor() {
    const e1 = new Event({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        ministryId: '33333333-3333-3333-3333-333333333331' as MinistryId,
        title: 'Youth Gathering',
        start: parseInstant({ value: '2024-06-05T10:00:00Z' }),
        end: parseInstant({ value: '2024-06-05T12:00:00Z' }),
        status: 'draft',
      },
      id: '66666666-6666-6666-6666-666666666661' as EventId,
    });
    const e2 = new Event({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        ministryId: '33333333-3333-3333-3333-333333333331' as MinistryId,
        title: 'Sunday Service',
        start: parseInstant({ value: '2024-06-04T10:00:00Z' }),
        end: parseInstant({ value: '2024-06-04T12:00:00Z' }),
        status: 'scheduled',
      },
      id: '66666666-6666-6666-6666-666666666662' as EventId,
    });

    this.events.set(e1.id, e1);
    this.events.set(e2.id, e2);

    const eventTimeBlock = new EventTimeBlock({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventId: e1.id,
        startTime: e1.start,
        endTime: e1.end,
        status: 'active',
      },
      id: '77777777-7777-7777-7777-777777777771' as EventTimeBlockId,
    });

    this.eventTimeBlocks.set(e1.id, [eventTimeBlock]);
  }

  async getById({ churchId, eventId: id }: GetEventInput): Promise<Event> {
    const e = this.events.get(id);
    if (!e || e.churchId !== churchId) {
      throw new NotFoundError('Event not found');
    }
    return e;
  }

  async listByIds(): Promise<Event[]> {
    return [];
  }

  async listWithEventTimeBlocks(): Promise<EventWithEventTimeBlocks[]> {
    return [];
  }

  async getWithEventTimeBlocks({
    churchId,
    eventId: id,
  }: GetEventInput): Promise<EventWithEventTimeBlocks> {
    const event = await this.getById({ churchId, eventId: id });
    const eventTimeBlocks = this.eventTimeBlocks.get(id) ?? [];
    return { event, eventTimeBlocks };
  }

  async create({
    churchId,
    input,
  }: CreateEventRepositoryInput): Promise<Event> {
    const id = `event-gen-${this.idCounter++}` as EventId;
    const e = new Event({
      props: {
        churchId,
        cycleId: input.cycleId,
        sourceTemplateId: input.sourceTemplateId,
        title: input.title,
        description: input.description,
        location: input.location,
        start: fromDate({ date: input.start }),
        end: fromDate({ date: input.end }),
        status: input.status ?? 'draft',
      },
      id,
    });
    this.events.set(e.id, e);
    return e;
  }

  async updateStatus({
    churchId,
    eventId: id,
    input,
  }: UpdateEventStatusRepositoryInput): Promise<void> {
    const e = await this.getById({ churchId, eventId: id });
    if (input.status === 'scheduled') {
      e.markScheduled();
    } else if (input.status === 'cancelled') {
      e.cancel();
    } else if (input.status === 'past') {
      e.markAsPast();
    }
    this.events.set(e.id, e);
  }

  async update({
    churchId,
    eventId: id,
    input,
  }: UpdateEventRepositoryInput): Promise<Event> {
    const e = await this.getById({ churchId, eventId: id });
    const updated = new Event({
      props: {
        churchId: e.churchId,
        cycleId: e.cycleId as CycleId,
        title: input.title ?? e.title,
        description: e.description,
        location: e.location,
        start: input.start ? fromDate({ date: input.start }) : e.start,
        end: input.end ? fromDate({ date: input.end }) : e.end,
        status: e.status,
      },
      id: e.id,
    });
    this.events.set(updated.id, updated);
    return updated;
  }
}

runEventRepositoryContractTests(
  async () => new MockEventRepository(),
  async () => {},
);
