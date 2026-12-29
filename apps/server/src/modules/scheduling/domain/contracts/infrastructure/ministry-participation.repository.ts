import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { AssignmentStatus } from '../../entities/assignment';
import type {
  MinistryParticipation,
  ParticipationState,
  ScheduleStage,
} from '../../entities/ministry-participation';
import type { ParticipationEventTimeBlockInclusion } from '../../entities/participation-event-time-block-inclusion';
import type { ScheduleListAccess } from '../../permissions/scheduling-access';
import type { ScheduleAssignmentSnapshot } from '../../schedule-last-told';
import type { ScheduleListPosition } from '../../schedule-list-cursor';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { Cycle, CycleState } from '@/modules/core/domain/entities/cycle';
import type { Event } from '@/modules/core/domain/entities/event';
import type { Ministry } from '@/modules/core/domain/entities/ministry';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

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

export interface GetParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

export interface LockParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx: TransactionContext;
}

export interface LockScheduleParticipationsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  tx: TransactionContext;
}

export interface LockMinistrySchedulesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

export interface ListParticipationsByMinistryEventsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventIds: EventId[];
  tx?: TransactionContext;
}

export interface CreateParticipationsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventIds: EventId[];
  tx?: TransactionContext;
}

export interface CreateParticipationInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListParticipationsByEventInput {
  churchId: ChurchId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListParticipationsByMinistryInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  state?: ParticipationState;
  /** Only the participations in this Cycle's Events. */
  cycleId?: CycleId;
  tx?: TransactionContext;
}

export interface ListParticipationsByMinistriesInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  state?: ParticipationState;
  tx?: TransactionContext;
}

export interface ListParticipationsByIdsInput {
  churchId: ChurchId;
  participationIds: MinistryParticipationId[];
  tx?: TransactionContext;
}

export interface UpdateParticipationStateInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  state: ParticipationState;
  tx?: TransactionContext;
}

export interface HasCycleStaffingInput {
  churchId: ChurchId;
  cycleId: CycleId;
  tx?: TransactionContext;
}

export interface ListInclusionsInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

export interface ListInclusionsByParticipationsInput {
  churchId: ChurchId;
  participationIds: MinistryParticipationId[];
  tx?: TransactionContext;
}

export interface FindAvailabilityRequestedAtInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface ServesLiveBlockInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

export interface TouchParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

export interface ListScheduleSummariesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

/** Iteration 3 (research.md R15/R16): one row per open `Cycle`
 * church-wide, annotated with this ministry's participation data. A cycle
 * the ministry has zero events in still appears, with `isPartOf: false`. */
export interface ScheduleSummaryRow {
  cycleId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isPartOf: boolean;
  eventCount: number;
  eventTimeBlockCount: number;
  status: 'not_started' | 'in_progress' | 'published';
  availabilityRequestedForAll: boolean;
  availabilityRequestedForAny: boolean;
}

export interface ListScheduleRowsInput {
  churchId: ChurchId;
  visibleTo: ScheduleListAccess;
  ministryId?: MinistryId;
  cycleId?: CycleId;
  cycleStates: CycleState[];
  /** Case-insensitive substring of the Ministry name or the Cycle name. */
  search?: string;
  stage?: ScheduleStage;
  /** Only current Schedules that wait on the leader: unfinished, or Published with an open Swap request. */
  attention?: boolean;
  /** Only rows after this position in the list order. */
  after?: ScheduleListPosition;
  limit: number;
  tx?: TransactionContext;
}

/** One active Ministry paired with one Cycle: a Schedule before its facts are read. */
export interface ScheduleCandidateRow {
  ministry: Ministry;
  cycle: Cycle;
}

export interface ScheduleListRow extends ScheduleCandidateRow {
  stage: ScheduleStage;
}

export interface ScheduleRowsPage {
  rows: ScheduleListRow[];
  /** Position of the last row, set only when more rows follow it. */
  next?: ScheduleListPosition;
}

export interface CountSchedulesByStageInput {
  churchId: ChurchId;
  visibleTo: ScheduleListAccess;
  tx?: TransactionContext;
}

export interface ScheduleStageCountRow {
  stage: ScheduleStage;
  count: number;
}

export interface ListSchedulesFactsInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  cycleIds: CycleId[];
  tx?: TransactionContext;
}

/** One Ministry's part of one Cycle. */
export interface SchedulePair {
  ministryId: MinistryId;
  cycleId: CycleId;
}

/** Facts of exactly these Schedules, not of every Ministry × Cycle among them. */
export interface ListSchedulePairFactsInput {
  churchId: ChurchId;
  schedules: SchedulePair[];
  tx?: TransactionContext;
}

/** One distinct MinistryParticipation state serving a block of a Schedule. */
export interface ListPublishedScheduleCyclesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Only Cycles whose last day is on or after this day. */
  from: Date;
  tx?: TransactionContext;
}

/** A Cycle whose Schedule of the Ministry is published. */
export interface PublishedScheduleCycleRow {
  cycleId: CycleId;
  cycleName: string;
}

export interface ScheduleServingStateRow {
  ministryId: string;
  cycleId: string;
  state: ParticipationState;
}

/** A Schedule's AvailabilityChecks still held by active Ministry Memberships. */
export interface ScheduleCheckCountRow {
  ministryId: string;
  cycleId: string;
  confirmed: number;
  asked: number;
}

export interface ScheduleCountRow {
  ministryId: string;
  cycleId: string;
  count: number;
}

export interface ScheduleSwapCountRow extends ScheduleCountRow {
  /** When the first of those Shifts starts. */
  firstShiftStart: Date;
}

/** Without `cycleIds`, every Schedule of those Ministries. */
export interface CountScheduleSwapsInput
  extends Omit<ListSchedulesFactsInput, 'cycleIds'> {
  cycleIds?: CycleId[];
}

export interface ListCycleStaffingInput {
  churchId: ChurchId;
  visibleTo: ScheduleListAccess;
  /** How many of the latest Open or Past Cycles to read. */
  cycleLimit: number;
  tx?: TransactionContext;
}

export interface ListMinistryStaffingInput {
  churchId: ChurchId;
  visibleTo: ScheduleListAccess;
  cycleId: CycleId;
  tx?: TransactionContext;
}

/** Headcount of active requirements and the seats their live assignments hold. */
export interface StaffingTotals {
  /** People the requirements ask for. */
  needed: number;
  /** Seats held by a draft or pending assignment, never above `needed` per requirement. */
  filled: number;
}

export interface CycleStaffingRow extends StaffingTotals {
  cycleId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  /** Availability checks not withdrawn, from active memberships. */
  asked: number;
  /** Of `asked`, the checks the volunteer answered. */
  answered: number;
}

export interface MinistryStaffingRow extends StaffingTotals {
  ministryId: string;
  name: string;
}

export interface SaveScheduleLastToldInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  volunteerId: VolunteerId;
  assignments: ScheduleAssignmentSnapshot[];
  tx: TransactionContext;
}

export interface ListScheduleLastToldInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  tx?: TransactionContext;
}

export interface ScheduleLastToldRow {
  volunteerId: VolunteerId;
  assignments: ScheduleAssignmentSnapshot[];
  toldAt: Instant;
}

/** One Volunteer's last-told Schedule, named by its Ministry and Cycle. */
export interface ScheduleLastToldBySchedulesRow extends ScheduleLastToldRow {
  ministryId: MinistryId;
  cycleId: CycleId;
}

/** A published participation with the Event it serves; the Event names its Cycle. */
export interface PublishedScheduleParticipation {
  participation: MinistryParticipation;
  event: Event;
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

export interface RemoveLastToldAssignmentsInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** The cancelled Assignments; every other last-told entry stays. */
  assignmentIds: AssignmentId[];
  tx: TransactionContext;
}

export interface MinistryParticipationRepository {
  listScheduleLastTold(
    input: ListScheduleLastToldInput,
  ): Promise<ScheduleLastToldRow[]>;
  /** Last-told rows of the Schedules, in one read. */
  listScheduleLastToldBySchedules(
    input: ListSchedulePairFactsInput,
  ): Promise<ScheduleLastToldBySchedulesRow[]>;
  /**
   * Published participations of the Schedules whose Event is not cancelled, in
   * one read: earliest Event first, as `listCycleEvents`.
   */
  listPublishedScheduleParticipations(
    input: ListSchedulePairFactsInput,
  ): Promise<PublishedScheduleParticipation[]>;
  saveScheduleLastTold(input: SaveScheduleLastToldInput): Promise<void>;
  getById(input: GetParticipationInput): Promise<MinistryParticipation>;
  /** Holds the row until `tx` ends, so its state cannot change under the caller. */
  lockById(input: LockParticipationInput): Promise<MinistryParticipation>;
  /**
   * The Schedule lock of every Cycle of the Ministry that is not past, taken
   * in Cycle id then participation id order: the same rows and order as
   * `lockSchedule` per Cycle in Cycle id order.
   */
  lockMinistrySchedules(input: LockMinistrySchedulesInput): Promise<void>;
  /** Every participation of the (Ministry, Cycle), locked until commit. */
  lockSchedule(
    input: LockScheduleParticipationsInput,
  ): Promise<MinistryParticipation[]>;
  /** The Ministry's participations in these Events, in one read. */
  listByMinistryEvents(
    input: ListParticipationsByMinistryEventsInput,
  ): Promise<MinistryParticipation[]>;
  create(input: CreateParticipationInput): Promise<MinistryParticipation>;
  /** One insert for every Event, in the order of `eventIds`; an Event whose participation
   * already exists (created concurrently) is skipped and left out of the result. */
  createMany(
    input: CreateParticipationsInput,
  ): Promise<MinistryParticipation[]>;
  listByEvent(
    input: ListParticipationsByEventInput,
  ): Promise<MinistryParticipation[]>;
  /**
   * One participation per active Ministry, at its Schedule's stage in the Cycle
   * (`deriveScheduleParticipationState`). Returns those Ministries.
   */
  seedParticipations(
    input: SeedPlanningParticipationsInput,
  ): Promise<SeededMinistry[]>;
  /**
   * Whether any Event of the Cycle has inclusions, Shifts, a Participation
   * past preparing, or the Cycle has an availability check.
   */
  hasCycleStaffing(input: HasCycleStaffingInput): Promise<boolean>;
  listByMinistry(
    input: ListParticipationsByMinistryInput,
  ): Promise<MinistryParticipation[]>;
  /**
   * The Ministries' participations in one read: by Ministry, then Cycle, each by
   * name as people read it, then earliest Event first.
   */
  listByMinistries(
    input: ListParticipationsByMinistriesInput,
  ): Promise<MinistryParticipation[]>;
  listByIds(
    input: ListParticipationsByIdsInput,
  ): Promise<MinistryParticipation[]>;
  updateState(
    input: UpdateParticipationStateInput,
  ): Promise<MinistryParticipation>;
  listInclusions(
    input: ListInclusionsInput,
  ): Promise<ParticipationEventTimeBlockInclusion[]>;
  /** Every listed participation's inclusions in one read, in `listInclusions`'s order. */
  listInclusionsByParticipations(
    input: ListInclusionsByParticipationsInput,
  ): Promise<ParticipationEventTimeBlockInclusion[]>;
  touch(input: TouchParticipationInput): Promise<void>;
  /** Whether the participation's Ministry serves a live (not cancelled) block of its Event, ended or not. */
  servesLiveBlock(input: ServesLiveBlockInput): Promise<boolean>;
  /** When the Ministry first asked for availability in the Cycle: its earliest Availability Check. Null before any ask. */
  findAvailabilityRequestedAt(
    input: FindAvailabilityRequestedAtInput,
  ): Promise<Date | null>;
  listScheduleSummaries(
    input: ListScheduleSummariesInput,
  ): Promise<ScheduleSummaryRow[]>;
  /**
   * Active Ministry × Cycle pairs in scope with their stage, filtered and paged in the list order:
   * current Schedules by stage, then Past ones; newest Cycle first, then Ministry name and id.
   */
  listScheduleRows(input: ListScheduleRowsInput): Promise<ScheduleRowsPage>;
  /** Every active Ministry × Open Cycle pair in scope, per stage; stages with none are left out. */
  countCurrentSchedulesByStage(
    input: CountSchedulesByStageInput,
  ): Promise<ScheduleStageCountRow[]>;
  /** Leaves out opted-out MinistryParticipations and cancelled Events; a cancelled block's inclusion still counts (Ask moves the whole Schedule). */
  listScheduleServingStates(
    input: ListSchedulesFactsInput,
  ): Promise<ScheduleServingStateRow[]>;
  /** Schedules no leader has started: every MinistryParticipation, outside cancelled Events, `preparing` and never saved, whatever it serves. */
  listUntouchedSchedules(
    input: ListSchedulesFactsInput,
  ): Promise<SchedulePair[]>;
  /** Cycles where every serving MinistryParticipation of the Ministry is published, earliest Cycle first, then id. */
  listPublishedScheduleCycles(
    input: ListPublishedScheduleCyclesInput,
  ): Promise<PublishedScheduleCycleRow[]>;
  countScheduleLateMarks(
    input: ListSchedulesFactsInput,
  ): Promise<ScheduleCountRow[]>;
  /** Active Assignments on shown blocks, cancelled ones included, per Schedule. */
  countScheduleAssignments(
    input: ListSchedulesFactsInput,
  ): Promise<ScheduleCountRow[]>;
  /** Persisted-open requests whose Shift has not started, per Schedule, soonest first. */
  countScheduleOpenSwapRequests(
    input: CountScheduleSwapsInput,
  ): Promise<ScheduleSwapCountRow[]>;
  /** Unfilled headcount of active, not-started requirements, per Schedule. */
  countScheduleGaps(
    input: ListSchedulesFactsInput,
  ): Promise<ScheduleCountRow[]>;
  countScheduleChecks(
    input: ListSchedulesFactsInput,
  ): Promise<ScheduleCheckCountRow[]>;
  /** The latest Open or Past Cycles, oldest first, with staffing and availability totals in scope. */
  listCycleStaffing(input: ListCycleStaffingInput): Promise<CycleStaffingRow[]>;
  /** Serving Ministries of one Cycle, least covered first, then by name and id. */
  listMinistryStaffing(
    input: ListMinistryStaffingInput,
  ): Promise<MinistryStaffingRow[]>;
  /**
   * Row-locks (`FOR NO KEY UPDATE`, ascending id) the Event's
   * MinistryParticipations, the lock Assignment removal and preparation
   * saves take; needs `tx`.
   */
  lockByEvent(input: LockEventParticipationsInput): Promise<void>;
  /** Active Ministries opted into (or staffing) the scope's blocks, by name: move and cancellation impact. */
  listScopeParticipatingMinistries(
    input: ListScopeParticipatingMinistriesInput,
  ): Promise<ScopeParticipatingMinistry[]>;
  /**
   * Drops only these Assignments' entries from every last-told snapshot of
   * the Cycle, keeping each row (even emptied) and its `toldAt`, so Send
   * updates neither reports them as removals nor loses a genuine change.
   */
  removeLastToldAssignments(
    input: RemoveLastToldAssignmentsInput,
  ): Promise<void>;
}

export interface ScheduleStagesInput {
  churchId: ChurchId;
  visibleTo: ScheduleListAccess;
  ministryId?: MinistryId;
  cycleId?: CycleId;
  cycleStates: CycleState[];
  search?: string;
  tx?: TransactionContext;
}

export interface AssignmentCountInput {
  statuses: readonly AssignmentStatus[];
}
