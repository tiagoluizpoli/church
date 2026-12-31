import type { DomainError } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { EventId } from '../../branded-ids/event-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { Church } from '../../entities/church';
import type { Cycle } from '../../entities/cycle';
import type { Event, EventWithEventTimeBlocks } from '../../entities/event';
import type { EventTimeBlock } from '../../entities/event-time-block';
import type {
  CancellationScope,
  EventCancellationImpact,
  ResolvedCancellationScope,
} from '../../services/planning/event-cancellation.types';
import type { EditProposal } from '../../services/planning/event-edit.types';
import type {
  InstantBounds,
  MoveProposal,
} from '../../services/planning/event-move.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CycleOpenInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** The Draft Events Open schedules, with every block. */
  draftEvents: EventWithEventTimeBlocks[];
  timeZone: string;
  tx: TransactionContext;
}

export interface EventAddedInput {
  churchId: ChurchId;
  church: Church;
  cycle: Cycle;
  /** Written with its blocks, or before them when templates are applied. */
  event: Event;
  /** Who added it by hand; absent when templates are applied to a Draft. */
  actingUserId?: UserId;
  tx: TransactionContext;
}

export interface EventTimeBlockAddedInput {
  churchId: ChurchId;
  /** Added on its own to a Draft Event, or by an edit after Open. */
  eventTimeBlock: EventTimeBlock;
  tx: TransactionContext;
}

export interface EventChangeLockInput {
  churchId: ChurchId;
  eventId: EventId;
  tx: TransactionContext;
}

/** A move of a scheduled Event or one of its blocks, as Core proposes it. */
export interface EventMoveInput {
  churchId: ChurchId;
  church: Church;
  cycle: Cycle;
  /** As stored before the move. */
  event: Event;
  proposal: MoveProposal;
  tx: TransactionContext;
}

/** An edit of a scheduled Event, as Core proposes it. */
export interface EventEditInput {
  churchId: ChurchId;
  church: Church;
  cycle: Cycle;
  /** As stored before the edit. */
  event: Event;
  /** Every block of the Event as stored, cancelled ones included. */
  eventTimeBlocks: EventTimeBlock[];
  proposal: EditProposal;
  /** The one instant preview and apply judge started Shifts by. */
  now: Instant;
  tx: TransactionContext;
}

export interface EventChangeWithdrawInput {
  /** The ChurchAdmin who confirms; audits the withdrawals. */
  actingUserId: UserId;
}

export interface EventMovedInput {
  actingUserId: UserId;
  /** The blocks Core moved by the proposal's delta. */
  eventTimeBlockIds: EventTimeBlockId[];
  /** The bounds the leaders are told: the Event's, or the moved block's. */
  previous: InstantBounds;
  proposed: InstantBounds;
}

/** A kept block whose label or bounds an edit changed. */
export interface RetimedEventTimeBlock {
  eventTimeBlockId: EventTimeBlockId;
  previous: InstantBounds;
  proposed: InstantBounds;
}

export interface EventEditedInput {
  actingUserId: UserId;
  retimedEventTimeBlocks: RetimedEventTimeBlock[];
  /** The blocks Core cancelled because the edit left them out. */
  droppedEventTimeBlockIds: EventTimeBlockId[];
  /** The blocks whose Ministries' leaders are told. */
  notifiedEventTimeBlockIds: EventTimeBlockId[];
  previous: InstantBounds;
  proposed: InstantBounds;
}

/**
 * A Module's row that a move or edit would double-book, which confirm
 * withdraws: the move and edit previews list it. The ids are the Module's own.
 */
export interface EventChangeClash {
  assignmentId: string;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: string;
  volunteerId: VolunteerId;
  volunteerName: string;
  ministryId: MinistryId;
  ministryName: string;
  /** The Shift bounds after the change. */
  proposedStart: Instant;
  proposedEnd: Instant;
}

/** A Module's answer to one move or edit, read after the caller's locks. */
export interface EventChangeAnswer {
  /** The active Assignments the change would double-book. */
  clashes: EventChangeClash[];
  /** Confirm, before Core writes: withdraws the clashes. */
  withdraw(input: EventChangeWithdrawInput): Promise<void>;
}

export interface EventMoveAnswer extends EventChangeAnswer {
  /** Confirm, once Core moved the Event and its blocks. */
  applyMove(input: EventMovedInput): Promise<void>;
}

export interface EventEditAnswer extends EventChangeAnswer {
  /** Confirm, once Core changed the Event and added and cancelled blocks. */
  applyEdit(input: EventEditedInput): Promise<void>;
}

/** A cancellation of a scheduled Event or one of its blocks, as Core resolves it. */
export interface EventCancellationInput {
  churchId: ChurchId;
  church: Church;
  cycle: Cycle;
  event: Event;
  scope: CancellationScope;
  /** The scope's own bounds and its active blocks. */
  resolved: ResolvedCancellationScope;
  tx: TransactionContext;
}

export type { EventCancellationImpact };

export interface EventCancelledInput {
  /** The ChurchAdmin who confirms; audits the cancellations. */
  actingUserId: UserId;
  /** The scope is hidden as it is cancelled. */
  hidden: boolean;
}

export interface EventCancelledResult {
  /** The open SwapRequests the cancellation closed. */
  openSwapRequestCount: number;
}

/** A Module's answer to one cancellation, read after the caller's locks. */
export interface EventCancellationAnswer {
  impact: EventCancellationImpact;
  /** Anyone assigned in the scope, told now or not. */
  hasPeopleAssigned: boolean;
  /** Confirm, before Core marks the scope cancelled: tells people, ends this Module's data. */
  cancel(input: EventCancelledInput): Promise<EventCancelledResult>;
}

/**
 * The calendar change extension point (ADR-0022, spec #1541): Core changes
 * Cycles, Events and blocks and asks each Module that keeps data about them.
 * Integrity: it applies whatever the Module's state, but what it lets Core
 * show hides while the Module is off. Every part runs in the
 * caller's transaction, after the caller's locks, where the caller does that
 * work; a throw rolls the whole change back.
 */
export interface ICalendarChange {
  /** The Module that answers: what it lets Core show hides while this is off. */
  readonly module: string;
  /** Before Open writes anything: the refusal to throw, or undefined. */
  guardOpen(input: CycleOpenInput): Promise<DomainError | undefined>;
  /** The Open summary (read only): the Ministries this Module would pre-fill. */
  previewOpen(input: CycleOpenInput): Promise<MinistryId[]>;
  /** Open, after Core opened the Cycle and copied the usual serves. */
  applyOpen(input: CycleOpenInput): Promise<void>;
  /** An Event was created by hand or by applying templates. */
  applyEventAdded(input: EventAddedInput): Promise<void>;
  /** A block was added to an existing Event. */
  applyEventTimeBlockAdded(input: EventTimeBlockAddedInput): Promise<void>;
  /** Move, edit or cancel confirm, right after Core's Church lock: this Module's locks. */
  lockEventChange(input: EventChangeLockInput): Promise<void>;
  /** Move preview and confirm, after Core's refusals; reads only. */
  answerEventMove(input: EventMoveInput): Promise<EventMoveAnswer>;
  /**
   * Edit preview and confirm, after Core's refusals; reads only. Throws this
   * Module's refusal of the edit (a dropped block it staffs).
   */
  answerEventEdit(input: EventEditInput): Promise<EventEditAnswer>;
  /** Cancel preview and confirm, after Core's refusals; reads only. */
  answerEventCancellation(
    input: EventCancellationInput,
  ): Promise<EventCancellationAnswer>;
}
