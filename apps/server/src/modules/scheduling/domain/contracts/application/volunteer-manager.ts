import type { AppConfig } from '@church/app-config';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { AvailabilityCheckId } from '../../branded-ids/availability-check-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { Assignment } from '../../entities/assignment';
import type { AvailabilityCheckState } from '../../entities/availability-check';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { CheckDayState } from '../../services/scheduling/availability-check-days.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { EventWithEventTimeBlocks } from '@/modules/core/domain/entities/event';
import type { Volunteer } from '@/modules/core/domain/entities/volunteer';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type {
  AvailabilityCheckRepository,
  CheckContext,
} from '@/modules/scheduling/domain/contracts/infrastructure/availability-check.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/modules/scheduling/domain/contracts/infrastructure/swap-request.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface VolunteerScheduleAssignment {
  assignmentId: string;
  eventId: string;
  eventTitle: string;
  shiftId: string;
  startTime: Instant;
  endTime: Instant;
  /** When to arrive: on the Ministry's first Shift in its block, Prep time before its start; null otherwise. */
  arrivalTime: Instant | null;
  ministryId: string;
  ministryName: string;
  sectorName: string;
  roleId: string;
  roleName: string;
  status: 'pending';
  /** Its Event or EventTimeBlock is cancelled; listed until the Shift's start. */
  cancelled: boolean;
  /** An open Swap request on a not-yet-started Shift. */
  swapRequested: boolean;
  /** A cover put the caller in as the Replacement. */
  replacing: boolean;
}

/** One Ministry's part of one open Cycle, published. */
export interface VolunteerPublishedScheduleSummary {
  ministryId: string;
  ministryName: string;
  cycleId: string;
  cycleName: string;
}

/** Counts over the listed Assignments, for the page header. */
export interface VolunteerScheduleCounts {
  upcoming: number;
  /** Starting in the current calendar month in the Church Timezone. */
  thisMonth: number;
  openSwaps: number;
}

/** What the filters can choose from, over the whole unfiltered list. */
export interface VolunteerScheduleFilterOptions {
  /** `yyyy-MM` months, in the Church Timezone, with at least one Assignment; ascending. */
  months: string[];
  /** The Ministries the Volunteer serves in, by name. */
  ministries: { id: string; name: string }[];
}

export interface VolunteerPublishedSchedule {
  /** Filtered by `filters`; everything else ignores them. */
  assignments: VolunteerScheduleAssignment[];
  schedules: VolunteerPublishedScheduleSummary[];
  counts: VolunteerScheduleCounts;
  /** The soonest listed Assignment, whatever the filters. */
  next: VolunteerScheduleAssignment | null;
  options: VolunteerScheduleFilterOptions;
}

export interface MinistryScheduleRow {
  shiftId: string;
  sectorId: string;
  /** The Shift's own label; null when unlabelled (the client shows its time). */
  shiftLabel: string | null;
  shiftStart: string;
  shiftEnd: string;
  sectorName: string;
  roleName: string;
  /** The Shift's Event or EventTimeBlock is cancelled. */
  cancelled: boolean;
  /**
   * Absent for an unfilled place ('Open'); null for a place filled by a Person
   * who deleted their account (spec #1545), shown as "Conta excluída".
   */
  volunteerDisplayName?: string | null;
  /** The caller holds this place. */
  isYou: boolean;
  /** Present only on the caller's own places, to link to the Assignment. */
  assignmentId?: string;
}

export interface MinistryScheduleEvent {
  eventId: string;
  title: string;
  start: string;
  end: string;
  cancelled: boolean;
  assignmentCount: number;
  rows: MinistryScheduleRow[];
}

export interface MinistrySchedule {
  ministryId: string;
  ministryName: string;
  cycleId: string;
  cycleName: string;
  published: boolean;
  events: MinistryScheduleEvent[];
  counts: MinistryScheduleCounts;
  options: MinistryScheduleOptions;
}

/** The assembled full schedule and what its filters need to read. */
export interface FilterMinistryScheduleInput {
  events: MinistryScheduleEvent[];
  /** Each listed Event's Assignments, for the name search. */
  eventData: {
    event: { id: unknown };
    assignments: { volunteerId: unknown }[];
  }[];
  volunteerNames: Map<string, string | undefined>;
  filters?: MinistryScheduleFilters;
}

/** What the filters can pick, over the whole schedule. */
export interface MinistryScheduleOptions {
  dates: { eventId: string; title: string; start: string }[];
  sectors: { id: string; name: string }[];
}

/** The full schedule's header figures, counted over the listed Events. */
export interface MinistryScheduleCounts {
  /** Places the caller holds. */
  yourShifts: number;
  events: number;
  /** Open places on Shifts that are neither cancelled nor started. */
  openPlaces: number;
  /** Distinct Volunteers holding a place; each place of a deleted account counts as one. */
  people: number;
}

/** One filled place on a roster. */
export interface AssignmentRosterPerson {
  /** Null for a Person who deleted their account (spec #1545): the place stays filled. */
  name: string | null;
  isYou: boolean;
  /** The Account photo's address; null without one. No id goes with it. */
  photoUrl: string | null;
}

export interface AssignmentRosterGroup {
  sectorName: string;
  roleName: string;
  people: AssignmentRosterPerson[];
  openCount: number;
}

export interface AssignmentDetail {
  assignmentId: string;
  eventId: string;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
  /** When to arrive: on the Ministry's first Shift in its block, Prep time before its start; null otherwise. */
  arrivalTime: Instant | null;
  cycleId: string;
  ministryId: string;
  ministryName: string;
  sectorName: string;
  roleName: string;
  leaderName: string | null;
  roster: AssignmentRosterGroup[];
  /** A cover took the caller off: the spot their request recorded, read-only until the Shift ends. */
  leftSchedule: boolean;
  /** The caller's own latest Swap request on this Assignment; null is "none". */
  swapRequest: {
    id: string;
    /** `open` past the Shift's start already reads as `expired`. */
    status: 'open' | 'withdrawn' | 'covered' | 'kept' | 'expired';
    /** The required reason; the field keeps its old name. */
    note: string | null;
    reply: string | null;
    raisedAt: Instant;
    /** When the Assignment's latest kept request was kept, so a new ask can say so. */
    keptAt: Instant | null;
    /** The leader looking into it, only while it reads open and they share the mark. */
    lookingLeaderName: string | null;
  } | null;
  /** A cover put the caller in as the Replacement; never who asked or why. */
  replacing: AssignmentReplacing | null;
}

/** How the caller stepped into a covered Swap request. */
export interface AssignmentReplacing {
  /** The leader who covered it. */
  arrangedByName: string | null;
  /** The leader's message to the Replacement. */
  message: string | null;
}

export interface FindCoveredSpotInput {
  churchId: ChurchId;
  assignmentId: AssignmentId;
  userId: UserId;
}

export interface GetAssignmentDetailInput {
  assignmentId: AssignmentId;
  userId: UserId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
}

export interface VolunteerAvailabilityCheckSummary {
  answerBy: CalendarDay | null;
  id: string;
  cycleId: string;
  cycleName: string;
  ministryId: string;
  ministryName: string;
  state: AvailabilityCheckState;
  confirmedAt?: Instant;
  /** Answerable Shifts only, while any are; otherwise every Shift of the check. */
  totalShiftCount: number;
  unavailableShiftCount: number;
  /** Shifts that still take an answer; 0 once nothing can be changed. */
  openShiftCount: number;
}

export interface VolunteerCheckShift {
  published: boolean;
  /** On the published schedule for this Shift. */
  assigned: boolean;
  shiftId: string;
  eventId: string;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
  label?: string;
  available: boolean;
  /**
   * The Volunteer can still change this answer: open check, not ended, and
   * unpublished, or published with an unfilled spot for a not-confirmed check.
   */
  answerable: boolean;
}

/** A check Shift before day grouping decides whether it is answerable. */
export interface UngroupedCheckShift
  extends Omit<VolunteerCheckShift, 'answerable'> {
  /** Unfilled spot, not started: keeps a published Shift open to a not-confirmed check. */
  openSpot: boolean;
}

export interface VolunteerCheckDay {
  /** Church-local day the Shifts start on. */
  date: CalendarDay;
  state: CheckDayState;
  shifts: VolunteerCheckShift[];
}

export interface VolunteerAvailabilityCheckCounts {
  openDays: number;
  pastDays: number;
  publishedDays: number;
  openShifts: number;
}

export interface VolunteerAvailabilityCheckDetail {
  answerBy: CalendarDay | null;
  readOnly: boolean;
  id: string;
  cycleId: string;
  cycleName: string;
  ministryId: string;
  ministryName: string;
  state: AvailabilityCheckState;
  confirmedAt?: Instant;
  /** Ascending date; Shifts inside keep their start-time order. */
  days: VolunteerCheckDay[];
  counts: VolunteerAvailabilityCheckCounts;
}

export interface CountAvailabilityChecksInput {
  volunteerId: VolunteerId;
  churchId: ChurchId;
}

export interface ListAvailabilityChecksInput
  extends CountAvailabilityChecksInput {
  /** Omitted: every state. */
  state?: AvailabilityCheckState;
}

export interface CheckStateInput {
  state: AvailabilityCheckState;
}

/** The Volunteer's checks in every state, whatever the list is filtered by. */
export interface VolunteerAvailabilityCheckStateCounts {
  total: number;
  pending: number;
  confirmed: number;
}

export interface GetAvailabilityCheckInput {
  checkId: AvailabilityCheckId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
}

export interface AnswerAvailabilityCheckInput {
  checkId: AvailabilityCheckId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
  shiftIds: ShiftId[];
  /** Church-local dates (`yyyy-MM-dd`); each expands to one unavailable shift per shift on that date. */
  wholeDayDates?: string[];
}

export interface VolunteerScheduleFilters {
  /** Case-insensitive literal substring of the Event title. */
  search?: string;
  /** `yyyy-MM`, matched on the Shift start's Church-Timezone day. */
  month?: string;
  ministryId?: string;
}

export interface GetPublishedScheduleInput {
  volunteerId: VolunteerId;
  churchId: ChurchId;
  filters?: VolunteerScheduleFilters;
}

export interface GetMinistryScheduleInput {
  ministryId: MinistryId;
  cycleId: CycleId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
  filters?: MinistryScheduleFilters;
}

/** Narrow the full schedule; counts and options always cover all of it. */
export interface MinistryScheduleFilters {
  eventId?: string;
  sectorId?: string;
  /** Only the Events where the caller holds a place. */
  mine?: boolean;
  /** Part of a serving Volunteer's name, case and accents ignored. */
  search?: string;
}

export interface InCancelledScopeInput {
  /** The Assignment's or Shift's Event with its blocks; absent reads as live. */
  group: EventWithEventTimeBlocks | undefined;
  eventTimeBlockId: EventTimeBlockId;
}

export interface ServingMonthsInput {
  churchDay: CalendarDay;
  count: number;
}

export interface InVolunteerOrderInput {
  assignments: Assignment[];
  volunteers: Volunteer[];
}

export interface RequirementCoverageInput {
  requirement: ShiftRequirement;
  assignments: Assignment[];
}

export interface GetOwnedCheckContextInput extends GetAvailabilityCheckInput {
  lockForAnswer?: boolean;
  tx?: TransactionContext;
}

export interface ResolveCheckDetailInput {
  context: CheckContext;
  input: GetAvailabilityCheckInput;
}

export interface HasStartedInput {
  startTime: Instant;
  at: Instant;
}

export interface IVolunteerManager {
  getPublishedSchedule(
    input: GetPublishedScheduleInput,
  ): Promise<VolunteerPublishedSchedule>;
  getMinistrySchedule(
    input: GetMinistryScheduleInput,
  ): Promise<MinistrySchedule>;
  getAssignmentDetail(
    input: GetAssignmentDetailInput,
  ): Promise<AssignmentDetail>;
  listAvailabilityChecks(
    input: ListAvailabilityChecksInput,
  ): Promise<VolunteerAvailabilityCheckSummary[]>;
  countAvailabilityChecks(
    input: CountAvailabilityChecksInput,
  ): Promise<VolunteerAvailabilityCheckStateCounts>;
  getAvailabilityCheck(
    input: GetAvailabilityCheckInput,
  ): Promise<VolunteerAvailabilityCheckDetail>;
  answerAvailabilityCheck(
    input: AnswerAvailabilityCheckInput,
  ): Promise<VolunteerAvailabilityCheckDetail>;
}

export interface DbVolunteerManagerDependencies {
  volunteerRepo: VolunteerRepository;
  assignmentRepo: AssignmentRepository;
  swapRequestRepo: SwapRequestRepository;
  unavailableShiftRepo: UnavailableShiftRepository;
  cycleRepo: CycleRepository;
  eventRepo: EventRepository;
  shiftRepo: ShiftRepository;
  ministryRepo: MinistryRepository;
  participationRepo: MinistryParticipationRepository;
  roleRepo: RoleRepository;
  availabilityCheckRepo: AvailabilityCheckRepository;
  churchRepo: ChurchRepository;
  authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'decidePermission'
  >;
  unitOfWork: UnitOfWork;
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
}

export interface SchedulingVolunteerHomeAnswerDependencies {
  assignmentRepo: AssignmentRepository;
  swapRequestRepo: SwapRequestRepository;
  eventRepo: EventRepository;
  shiftRepo: ShiftRepository;
  participationRepo: MinistryParticipationRepository;
  roleRepo: RoleRepository;
  churchRepo: ChurchRepository;
  config: AppConfig;
}
