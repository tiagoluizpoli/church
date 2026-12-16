import type { ChurchId } from '../../branded-ids/church-id';
import type { CycleId } from '../../branded-ids/cycle-id';
import type { EventId } from '../../branded-ids/event-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { RoleId } from '../../branded-ids/role-id';
import type { SectorId } from '../../branded-ids/sector-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { ShiftRequirementId } from '../../branded-ids/shift-requirement-id';
import type { EventTimeBlock } from '../../entities/event-time-block';
import type { Shift } from '../../entities/shift';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { InstantBounds } from '../../services/planning/event-move.types';
import type { TransactionContext } from './transaction-context';

export interface CreateShiftsInput {
  churchId: ChurchId;
  shifts: Shift[];
  tx?: TransactionContext;
}

export interface CreateEventTimeBlockShiftsInput {
  churchId: ChurchId;
  eventTimeBlock: EventTimeBlock;
  tx?: TransactionContext;
}

export interface GetShiftInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  tx?: TransactionContext;
}

export interface ListShiftConflictFactsInput {
  churchId: ChurchId;
  shiftIds: ShiftId[];
  tx?: TransactionContext;
}

export interface ShiftConflictFacts {
  shift: Shift;
  ministryName: string;
  eventTitle: string;
}

export interface ListShiftsByParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  /** Leave out hidden Events and EventTimeBlocks, as every non-admin read does. */
  shownOnly?: boolean;
  tx?: TransactionContext;
}

export interface ListShiftsByParticipationsInput
  extends Omit<ListShiftsByParticipationInput, 'participationId'> {
  participationIds: MinistryParticipationId[];
}

export interface ListShiftsByEventTimeBlockInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
  /** Holds the rows until commit: answers and Assignments referencing them wait. */
  forUpdate?: boolean;
  tx?: TransactionContext;
}

export interface UpdateShiftInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  startTime?: Date;
  endTime?: Date;
  label?: string | null;
  tx?: TransactionContext;
}

export interface DeleteShiftInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  tx?: TransactionContext;
}

export interface DeleteShiftsByEventTimeBlockInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  eventTimeBlockId: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface SaveShiftRequirementInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  participationId: MinistryParticipationId;
  roleId: RoleId;
  /** Matched with the Shift and Role. */
  sectorId: SectorId;
  peopleNeeded: number;
  notes?: string;
  tx?: TransactionContext;
}

export interface DeleteShiftRequirementsInput {
  churchId: ChurchId;
  shiftRequirementIds: ShiftRequirementId[];
  tx?: TransactionContext;
}

/** `live` leaves out the requirements of a cancelled EventTimeBlock or Event. */
/**
 * `live`: on a live EventTimeBlock. `upcoming`: also on a Shift that has not
 * started, under a Sector and Role that are not archived (the Schedules list's
 * gap rule).
 */
export type RequirementSelection = 'live' | 'upcoming' | 'all';

export interface ListRequirementsByParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  /** Omitted: `all`. */
  requirements?: RequirementSelection;
  tx?: TransactionContext;
}

export interface ListRequirementsByParticipationsInput
  extends Omit<ListRequirementsByParticipationInput, 'participationId'> {
  participationIds: MinistryParticipationId[];
}

export interface ListRequirementsByEventTimeBlocksInput {
  churchId: ChurchId;
  eventTimeBlockIds: EventTimeBlockId[];
  tx?: TransactionContext;
}

export interface ListRequirementsByIdsInput {
  churchId: ChurchId;
  shiftRequirementIds: ShiftRequirementId[];
  tx?: TransactionContext;
}

export interface GetRequirementForShiftInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  shiftRequirementId: ShiftRequirementId;
  tx?: TransactionContext;
}

export interface ListShiftsByIdsInput {
  churchId: ChurchId;
  shiftIds: ShiftId[];
  tx?: TransactionContext;
}

export interface MoveEventShiftsInput {
  churchId: ChurchId;
  eventTimeBlockIds: EventTimeBlockId[];
  /** Added to each of the blocks' Shifts' start and end. */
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

export interface RetimedShift extends InstantBounds {
  shiftId: ShiftId;
}

export interface RetimeShiftsInput {
  churchId: ChurchId;
  /** The new bounds of the Shifts, computed by the caller. */
  shifts: RetimedShift[];
  tx: TransactionContext;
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

export interface ShiftRepository {
  /** The Church's Shifts among the ids, in one read, earliest start first. */
  listByIds(input: ListShiftsByIdsInput): Promise<Shift[]>;
  listConflictFacts(
    input: ListShiftConflictFactsInput,
  ): Promise<ShiftConflictFacts[]>;
  createMany(input: CreateShiftsInput): Promise<Shift[]>;
  /** One whole-block Shift for every participation of the block's Event. */
  createForEventTimeBlock(
    input: CreateEventTimeBlockShiftsInput,
  ): Promise<void>;
  /** Shifts every Shift of the blocks by one delta. */
  moveEventShifts(input: MoveEventShiftsInput): Promise<void>;
  /** The Shifts of the blocks, every one of them. */
  listEventShifts(input: ListEventShiftsInput): Promise<EventShiftBounds[]>;
  /** Sets each Shift's bounds. */
  retimeShifts(input: RetimeShiftsInput): Promise<void>;
  getById(input: GetShiftInput): Promise<Shift>;
  listByParticipation(input: ListShiftsByParticipationInput): Promise<Shift[]>;
  /** Every listed participation's Shifts in one read, in `listByParticipation`'s order. */
  listByParticipations(
    input: ListShiftsByParticipationsInput,
  ): Promise<Shift[]>;
  listByEventTimeBlock(
    input: ListShiftsByEventTimeBlockInput,
  ): Promise<Shift[]>;
  update(input: UpdateShiftInput): Promise<Shift>;
  deleteById(input: DeleteShiftInput): Promise<void>;
  deleteByEventTimeBlock(
    input: DeleteShiftsByEventTimeBlockInput,
  ): Promise<void>;
  saveRequirement(input: SaveShiftRequirementInput): Promise<ShiftRequirement>;
  deleteRequirements(input: DeleteShiftRequirementsInput): Promise<void>;
  listRequirementsByParticipation(
    input: ListRequirementsByParticipationInput,
  ): Promise<ShiftRequirement[]>;
  /** One read, in `listRequirementsByParticipation`'s order. */
  listRequirementsByParticipations(
    input: ListRequirementsByParticipationsInput,
  ): Promise<ShiftRequirement[]>;
  /** Every Ministry's on the blocks, in one read: Sector name, Role name, then id. */
  listRequirementsByEventTimeBlocks(
    input: ListRequirementsByEventTimeBlocksInput,
  ): Promise<ShiftRequirement[]>;
  listRequirementsByIds(
    input: ListRequirementsByIdsInput,
  ): Promise<ShiftRequirement[]>;
  getRequirementForShift(
    input: GetRequirementForShiftInput,
  ): Promise<ShiftRequirement>;
  /**
   * The cancelled Events and cancelled-block Shifts of the Cycles, in one read;
   * a Cycle with nothing cancelled is absent. Hidden scopes included.
   */
  listCycleCancellations(
    input: ListCycleCancellationsInput,
  ): Promise<CycleCancellations[]>;
}
