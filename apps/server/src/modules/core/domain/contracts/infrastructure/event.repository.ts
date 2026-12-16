import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { EventId } from '../../branded-ids/event-id';
import type { EventTemplateId } from '../../branded-ids/event-template-id';
import type {
  Event,
  EventStatus,
  EventWithEventTimeBlocks,
} from '../../entities/event';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CreateEventInput {
  cycleId: CycleId;
  sourceTemplateId?: EventTemplateId;
  title: string;
  description?: string;
  location?: string;
  start: Date;
  end: Date;
  status?: EventStatus;
}

export interface UpdateEventStatusInput {
  status: EventStatus;
}

export interface UpdateEventInput {
  title?: string;
  start?: Date;
  end?: Date;
}

export interface GetEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface CreateEventRepositoryInput {
  churchId: ChurchId;
  input: CreateEventInput;
  tx?: TransactionContext;
}

export interface UpdateEventStatusRepositoryInput {
  churchId: ChurchId;
  eventId: EventId;
  input: UpdateEventStatusInput;
  tx?: TransactionContext;
}

export interface UpdateEventRepositoryInput {
  churchId: ChurchId;
  eventId: EventId;
  input: UpdateEventInput;
  tx?: TransactionContext;
}

export interface ListEventsByIdsInput {
  churchId: ChurchId;
  eventIds: EventId[];
  tx?: TransactionContext;
}

export interface EventRepository {
  /** The Church's Events among the ids, in one read, earliest start first. */
  listByIds(input: ListEventsByIdsInput): Promise<Event[]>;
  getById(input: GetEventInput): Promise<Event>;
  getWithEventTimeBlocks(
    input: GetEventInput,
  ): Promise<EventWithEventTimeBlocks>;
  /** `getWithEventTimeBlocks` for several Events in one read each, earliest first. */
  listWithEventTimeBlocks(
    input: ListEventsByIdsInput,
  ): Promise<EventWithEventTimeBlocks[]>;
  create(input: CreateEventRepositoryInput): Promise<Event>;
  updateStatus(input: UpdateEventStatusRepositoryInput): Promise<void>;
  update(input: UpdateEventRepositoryInput): Promise<Event>;
}
