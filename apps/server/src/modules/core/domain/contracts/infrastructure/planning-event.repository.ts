import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { EventId } from '../../branded-ids/event-id';
import type { EventTemplateId } from '../../branded-ids/event-template-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { TemplateTimeBlockId } from '../../branded-ids/template-time-block-id';
import type {
  Event,
  EventStatus,
  EventWithEventTimeBlocks,
} from '../../entities/event';
import type { InstantBounds } from '../../services/planning/event-move.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CreatePlanningEventInput {
  churchId: ChurchId;
  cycleId: CycleId;
  sourceTemplateId?: EventTemplateId;
  title: string;
  description?: string;
  location?: string;
  start: Date;
  end: Date;
  status: EventStatus;
  tx?: TransactionContext;
}

export interface UpdatePlanningEventInput {
  churchId: ChurchId;
  eventId: EventId;
  title?: string;
  description?: string;
  /** `null` clears the location. */
  location?: string | null;
  start?: Date;
  end?: Date;
  status?: EventStatus;
  isHidden?: boolean;
  tx?: TransactionContext;
}

export interface GetPlanningEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface DeletePlanningEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListCycleEventsInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** Leave out hidden Events and EventTimeBlocks, as every non-admin read does. */
  shownOnly?: boolean;
  tx?: TransactionContext;
}

export interface CreatePlanningEventTimeBlockInput {
  churchId: ChurchId;
  eventId: EventId;
  sourceTemplateTimeBlockId?: TemplateTimeBlockId;
  startTime: Date;
  endTime: Date;
  label?: string;
  isPublic?: boolean;
  place?: string;
  placeAddressId?: string;
  tx?: TransactionContext;
}

export interface MoveEventTimeBlocksInput {
  churchId: ChurchId;
  eventTimeBlockIds: EventTimeBlockId[];
  /** Added to each block's start and end. */
  deltaMs: number;
  tx: TransactionContext;
}

export interface RetimeEventTimeBlock extends InstantBounds {
  eventTimeBlockId: EventTimeBlockId;
  label: string;
}

export interface RetimeEventTimeBlocksInput {
  churchId: ChurchId;
  eventTimeBlocks: RetimeEventTimeBlock[];
  tx: TransactionContext;
}

export interface CancelEventTimeBlockInput {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  /** Absent: shown. */
  isHidden?: boolean;
  tx: TransactionContext;
}

export interface ListHiddenEventScopesInput {
  churchId: ChurchId;
  eventIds: string[];
  eventTimeBlockIds: string[];
}

/** The ids among those asked about that are hidden right now. */
export interface HiddenEventScopes {
  eventIds: string[];
  eventTimeBlockIds: string[];
}

export interface PlanningEventRepository {
  createEvent(input: CreatePlanningEventInput): Promise<Event>;
  updateEvent(input: UpdatePlanningEventInput): Promise<Event>;
  getEvent(input: GetPlanningEventInput): Promise<Event>;
  /**
   * Hard-deletes an event row. The `event → eventTimeBlock → shift → assignment`
   * foreign keys all cascade, so event time blocks, shifts and draft
   * assignments go with it; their audits stay. Only ever called
   * for `draft` events — those never reached `scheduled`, so no volunteer has
   * seen them (see BL-020 / issue #12).
   */
  deleteEvent(input: DeletePlanningEventInput): Promise<void>;
  listHiddenScopes(
    input: ListHiddenEventScopesInput,
  ): Promise<HiddenEventScopes>;
  listCycleEvents(
    input: ListCycleEventsInput,
  ): Promise<EventWithEventTimeBlocks[]>;
  createEventTimeBlock(
    input: CreatePlanningEventTimeBlockInput,
  ): Promise<EventTimeBlockId>;
  /** Shifts the blocks by one delta, recording each move. */
  moveEventTimeBlocks(input: MoveEventTimeBlocksInput): Promise<void>;
  /**
   * Sets each block's label and bounds, recording a move of every block
   * whose bounds change, as `moveEventTimeBlocks` does.
   */
  retimeEventTimeBlocks(input: RetimeEventTimeBlocksInput): Promise<void>;
  /** Sets one EventTimeBlock `cancelled`; its siblings stay as they are. */
  cancelEventTimeBlock(input: CancelEventTimeBlockInput): Promise<void>;
}
