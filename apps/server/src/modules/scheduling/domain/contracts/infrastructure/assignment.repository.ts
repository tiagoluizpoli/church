import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { ShiftRequirementId } from '../../branded-ids/shift-requirement-id';
import type { Assignment, AssignmentStatus } from '../../entities/assignment';
import type { CancellationScopeAssignment } from '../../services/scheduling/event-cancellation-staffing.types';
import type {
  MoveClashCandidate,
  MoveScopeAssignment,
} from '../../services/scheduling/event-move-staffing.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface CreateAssignmentInput {
  /** Restores a removed Assignment under its own id (an undone cover); new otherwise. */
  id?: AssignmentId;
  eventTimeBlockId?: EventTimeBlockId;
  participationId?: MinistryParticipationId;
  shiftId?: ShiftId;
  volunteerId: VolunteerId;
  shiftRequirementId: ShiftRequirementId;
  status?: AssignmentStatus;
  reason?: string;
  assignedBy?: UserId;
  /** With `id`: when it was first assigned. */
  assignedAt?: Instant;
}

export interface CreateAssignmentRepositoryInput {
  churchId: ChurchId;
  input: CreateAssignmentInput;
  tx?: TransactionContext;
}

export interface MoveAssignmentRepositoryInput extends GetAssignmentInput {
  shiftRequirementId: ShiftRequirementId;
}

export interface UpdateAssignmentStatusInput {
  status: AssignmentStatus;
  reason?: string;
}

export interface GetAssignmentInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  tx?: TransactionContext;
  /** Row-locks the Assignment (`FOR UPDATE`) so a racing removal waits; needs `tx`. */
  forUpdate?: boolean;
}

export interface FindAssignmentByEventTimeBlockAndVolunteerInput {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  volunteerId: VolunteerId;
  tx?: TransactionContext;
}

export interface AssignmentsByEventTimeBlockInput {
  churchId: ChurchId;
  eventTimeBlockId: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface AssignmentsByEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListAssignmentsByParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

/** `active` is the Assignments that hold a seat (`ACTIVE_ASSIGNMENT_STATUSES`). */
export type AssignmentSelection = 'active' | 'all';

/**
 * What a listing does with work an Event or EventTimeBlock cancellation touched:
 * `listed` keeps it, marked; `left-out` drops it.
 */
export type CancelledWork = 'listed' | 'left-out';

export interface ListAssignmentsByParticipationsInput {
  churchId: ChurchId;
  participationIds: MinistryParticipationId[];
  /** Omitted: `all`. */
  assignments?: AssignmentSelection;
  tx?: TransactionContext;
}

export interface ListAssignmentsByShiftInput {
  churchId: ChurchId;
  shiftId: ShiftId;
  tx?: TransactionContext;
}

export interface ListPublishedAssignmentsByVolunteerInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  /** Omitted: `listed`. */
  cancelledWork?: CancelledWork;
  /** Only Shifts that end after this Instant. */
  endingAfter?: Instant;
  tx?: TransactionContext;
}

export interface PublishedAssignment {
  assignment: Assignment;
  /** Its Event or EventTimeBlock is cancelled. */
  cancelled: boolean;
}

export interface ListAssignmentsByVolunteersInput {
  churchId: ChurchId;
  volunteerIds: VolunteerId[];
  tx?: TransactionContext;
}

export interface ListAssignmentsByVolunteerInRangeInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  startTime: Date;
  endTime: Date;
  tx?: TransactionContext;
}

export interface ListAssignmentsByRangeInput {
  churchId: ChurchId;
  startTime: Date;
  endTime: Date;
  tx?: TransactionContext;
}

export interface UpdateAssignmentStatusRepositoryInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  input: UpdateAssignmentStatusInput;
  tx?: TransactionContext;
}

export interface CountAssignmentsByVolunteerInRangeInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  startTime: Date;
  endTime: Date;
  statusFilter?: AssignmentStatus[];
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

export interface ListCancellationScopeAssignmentsInput {
  churchId: ChurchId;
  eventId: EventId;
  /** Only this EventTimeBlock's Assignments; absent for the whole Event. */
  eventTimeBlockId?: EventTimeBlockId;
  tx?: TransactionContext;
}

export interface AssignmentRepository {
  create(input: CreateAssignmentRepositoryInput): Promise<Assignment>;
  getById(input: GetAssignmentInput): Promise<Assignment>;
  findByEventTimeBlockAndVolunteer(
    input: FindAssignmentByEventTimeBlockAndVolunteerInput,
  ): Promise<Assignment | null>;
  listByEventTimeBlock(
    input: AssignmentsByEventTimeBlockInput,
  ): Promise<Assignment[]>;
  listByEvent(input: AssignmentsByEventInput): Promise<Assignment[]>;
  listByParticipation(
    input: ListAssignmentsByParticipationInput,
  ): Promise<Assignment[]>;
  /**
   * One read for every participation: in the order of `participationIds`, then
   * earliest Shift first, as `listByParticipation`.
   */
  listByParticipations(
    input: ListAssignmentsByParticipationsInput,
  ): Promise<Assignment[]>;
  listByShift(input: ListAssignmentsByShiftInput): Promise<Assignment[]>;
  /**
   * The Volunteer's Assignments on published participations, hidden work left
   * out: the published ones, plus what an Event or EventTimeBlock cancellation
   * cancelled (a Volunteer Transfer's own cancellation, which has a `reason`,
   * stays out). Earliest Shift first.
   */
  listPublishedByVolunteer(
    input: ListPublishedAssignmentsByVolunteerInput,
  ): Promise<PublishedAssignment[]>;
  listByVolunteers(
    input: ListAssignmentsByVolunteersInput,
  ): Promise<Assignment[]>;
  /** A Volunteer's Assignments whose Shift overlaps `[startTime, endTime)`; touching ends don't overlap. */
  listByVolunteerInRange(
    input: ListAssignmentsByVolunteerInRangeInput,
  ): Promise<Assignment[]>;
  listByRange(input: ListAssignmentsByRangeInput): Promise<Assignment[]>;
  move(input: MoveAssignmentRepositoryInput): Promise<Assignment>;
  updateStatus(input: UpdateAssignmentStatusRepositoryInput): Promise<void>;
  countByVolunteerInRange(
    input: CountAssignmentsByVolunteerInRangeInput,
  ): Promise<number>;
  deleteByEvent(input: AssignmentsByEventInput): Promise<void>;
  deleteById(input: GetAssignmentInput): Promise<void>;
  /** The active Assignments (draft, pending) on the move scope. */
  listMoveScopeAssignments(
    input: ListMoveScopeAssignmentsInput,
  ): Promise<MoveScopeAssignment[]>;
  /** Active Church Assignments of `volunteerIds` outside the scope, overlapping the window. */
  listMoveClashCandidates(
    input: ListMoveClashCandidatesInput,
  ): Promise<MoveClashCandidate[]>;
  /**
   * The active Assignments (draft, pending) on the cancellation
   * scope, flagged published (pending in a published Schedule) and
   * with an open SwapRequest, with the Shift-line facts N9 freezes.
   */
  listCancellationScopeAssignments(
    input: ListCancellationScopeAssignmentsInput,
  ): Promise<CancellationScopeAssignment[]>;
}
