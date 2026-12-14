import type {
  AssignmentId,
  ChurchId,
  CycleId,
  EventId,
  EventTemplateId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  TemplateTimeBlockId,
  VolunteerId,
} from '../../branded-ids';
import type {
  Event,
  EventStatus,
  EventWithEventTimeBlocks,
} from '../../entities/event';
import type { CancellationScopeAssignment } from '../../services/planning/event-cancellation.types';
import type {
  InstantBounds,
  MoveClashCandidate,
  MoveScopeAssignment,
} from '../../services/planning/event-move.types';
import type { TransactionContext } from './transaction-context';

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

export interface ListCycleCancellationsInput {
  churchId: ChurchId;
  cycleIds: CycleId[];
  tx?: TransactionContext;
}

/** What one Cycle has cancelled: whole Events and the Shifts of cancelled time blocks. */
export interface CycleCancellations {
  cycleId: CycleId;
  eventIds: EventId[];
  /** Shifts with a requirement whose block, or whose Event, is cancelled. */
  shiftIds: ShiftId[];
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

/** A Ministry that received a participation scaffold. */
export interface SeededMinistry {
  id: MinistryId;
  name: string;
}

export interface SeedPlanningParticipationsInput {
  churchId: ChurchId;
  cycleId: CycleId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListMoveScopeAssignmentsInput {
  churchId: ChurchId;
  eventId: EventId;
  /** Only this EventTimeBlock's Assignments; absent for the whole Event. */
  eventTimeBlockId?: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface ListMoveClashCandidatesInput {
  churchId: ChurchId;
  volunteerIds: VolunteerId[];
  /** The whole moved scope: its Assignments are never their own candidates. */
  excludedEventTimeBlockIds: EventTimeBlockId[];
  /** Only Shifts strictly overlapping `[startTime, endTime)` are returned. */
  startTime: Date;
  endTime: Date;
  tx?: TransactionContext;
}

export interface LockEventParticipationsInput {
  churchId: ChurchId;
  eventId: EventId;
  tx: TransactionContext;
}

export interface ListScopeParticipatingMinistriesInput {
  churchId: ChurchId;
  cycleId: CycleId;
  eventId: EventId;
  /** The scope's blocks; a Ministry participates when it opted into or staffs one. */
  eventTimeBlockIds: EventTimeBlockId[];
  tx: TransactionContext;
}

export interface ScopeParticipatingMinistry {
  id: MinistryId;
  name: string;
  /** A confirmed availability answer of the Ministry exists in the Cycle. */
  answersGiven: boolean;
}

export interface MoveEventTimeBlocksInput {
  churchId: ChurchId;
  eventTimeBlockIds: EventTimeBlockId[];
  /** Added to each block's and each of its Shifts' start and end. */
  deltaMs: number;
  tx: TransactionContext;
}

export interface ListEventShiftsInput {
  churchId: ChurchId;
  eventTimeBlockIds: EventTimeBlockId[];
  tx: TransactionContext;
}

export interface EventShiftBounds extends InstantBounds {
  shiftId: ShiftId;
  eventTimeBlockId: EventTimeBlockId;
}

export interface RetimedEventTimeBlock extends InstantBounds {
  eventTimeBlockId: EventTimeBlockId;
  label: string;
}

export interface RetimedShift extends InstantBounds {
  shiftId: ShiftId;
}

export interface RetimeEventTimeBlocksInput {
  churchId: ChurchId;
  eventTimeBlocks: RetimedEventTimeBlock[];
  /** The new bounds of the blocks' Shifts, computed by the caller. */
  shifts: RetimedShift[];
  tx: TransactionContext;
}

export interface ListCancellationScopeAssignmentsInput {
  churchId: ChurchId;
  eventId: EventId;
  /** Only this EventTimeBlock's Assignments; absent for the whole Event. */
  eventTimeBlockId?: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface CancelEventTimeBlockInput {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  /** Absent: shown. */
  isHidden?: boolean;
  tx: TransactionContext;
}

export interface DeleteScopeUnavailableShiftsInput {
  churchId: ChurchId;
  /** The cancelled blocks: every mark on one of their Shifts goes. */
  eventTimeBlockIds: EventTimeBlockId[];
  tx: TransactionContext;
}

export interface RemoveLastToldAssignmentsInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** The cancelled Assignments; every other last-told entry stays. */
  assignmentIds: AssignmentId[];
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
  /**
   * The cancelled Events and cancelled-block Shifts of the Cycles, in one read;
   * a Cycle with nothing cancelled is absent. Hidden scopes included.
   */
  listCycleCancellations(
    input: ListCycleCancellationsInput,
  ): Promise<CycleCancellations[]>;
  createEventTimeBlock(
    input: CreatePlanningEventTimeBlockInput,
  ): Promise<EventTimeBlockId>;
  /**
   * One participation per active Ministry, at its Schedule's stage in the Cycle
   * (`deriveScheduleParticipationState`). Returns those Ministries.
   */
  seedParticipations(
    input: SeedPlanningParticipationsInput,
  ): Promise<SeededMinistry[]>;
  /** The active Assignments (draft, pending) on the move scope. */
  listMoveScopeAssignments(
    input: ListMoveScopeAssignmentsInput,
  ): Promise<MoveScopeAssignment[]>;
  /** Active Church Assignments of `volunteerIds` outside the scope, overlapping the window. */
  listMoveClashCandidates(
    input: ListMoveClashCandidatesInput,
  ): Promise<MoveClashCandidate[]>;
  /**
   * Row-locks (`FOR NO KEY UPDATE`, ascending id) the Event's
   * MinistryParticipations, the lock Assignment removal and preparation
   * saves take; needs `tx`.
   */
  lockParticipations(input: LockEventParticipationsInput): Promise<void>;
  /** Active Ministries opted into (or staffing) the scope's blocks, by name: move and cancellation impact. */
  listScopeParticipatingMinistries(
    input: ListScopeParticipatingMinistriesInput,
  ): Promise<ScopeParticipatingMinistry[]>;
  /** Shifts the blocks and all of their Shifts by one delta. */
  moveEventTimeBlocks(input: MoveEventTimeBlocksInput): Promise<void>;
  /** The Shifts of the blocks, every one of them. */
  listEventShifts(input: ListEventShiftsInput): Promise<EventShiftBounds[]>;
  /**
   * Sets each block's label and bounds and each Shift's bounds, recording a
   * move of every block whose bounds change, as `moveEventTimeBlocks` does.
   */
  retimeEventTimeBlocks(input: RetimeEventTimeBlocksInput): Promise<void>;
  /**
   * The active Assignments (draft, pending) on the cancellation
   * scope, flagged published (pending in a published Schedule) and
   * with an open SwapRequest, with the Shift-line facts N9 freezes.
   */
  listCancellationScopeAssignments(
    input: ListCancellationScopeAssignmentsInput,
  ): Promise<CancellationScopeAssignment[]>;
  /** Sets one EventTimeBlock `cancelled`; its siblings stay as they are. */
  cancelEventTimeBlock(input: CancelEventTimeBlockInput): Promise<void>;
  /** Deletes the UnavailableShifts on the blocks' Shifts; returns how many. */
  deleteScopeUnavailableShifts(
    input: DeleteScopeUnavailableShiftsInput,
  ): Promise<number>;
  /**
   * Drops only these Assignments' entries from every last-told snapshot of
   * the Cycle, keeping each row (even emptied) and its `toldAt`, so Send
   * updates neither reports them as removals nor loses a genuine change.
   */
  removeLastToldAssignments(
    input: RemoveLastToldAssignmentsInput,
  ): Promise<void>;
}
