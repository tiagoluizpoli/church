import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  AssignmentId,
  AvailabilityCheckId,
  ChurchId,
  CycleId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type { Assignment } from '../../entities/assignment';
import type { AvailabilityCheckState } from '../../entities/availability-check';
import type { EventWithEventTimeBlocks } from '../../entities/event';
import type {
  Notification,
  NotificationOwner,
} from '../../entities/notification';
import type { ShiftRequirement } from '../../entities/shift-requirement';
import type { CheckDayState } from '../../services/scheduling/availability-check-days.types';
import type { IAuthorityManager } from './authority-manager';
import type { IInboxPageRewording } from './notification-kind-registry';
import type { AssignmentRepository } from '@/domain/contracts/infrastructure/assignment.repository';
import type {
  AvailabilityCheckRepository,
  CheckContext,
} from '@/domain/contracts/infrastructure/availability-check.repository';
import type { ChurchRepository } from '@/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '@/domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '@/domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '@/domain/contracts/infrastructure/ministry-participation.repository';
import type { NotificationRepository } from '@/domain/contracts/infrastructure/notification.repository';
import type { RoleRepository } from '@/domain/contracts/infrastructure/role.repository';
import type { ShiftRepository } from '@/domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '@/domain/contracts/infrastructure/swap-request.repository';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { UnavailableShiftRepository } from '@/domain/contracts/infrastructure/unavailable-shift.repository';
import type { UnitOfWork } from '@/domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '@/domain/contracts/infrastructure/volunteer.repository';

export interface DashboardAssignmentItem {
  assignmentId: string;
  eventTimeBlockId: string;
  shiftId: string;
  participationId: string;
  roleId: string;
  roleName: string;
  sectorName: string;
  startTime: string;
  endTime: string;
  status: 'pending';
  timingState: 'in_progress' | 'upcoming';
  /** An open Swap request is waiting on the Ministry leader. */
  swapRequested: boolean;
  /** A cover put the caller in as the Replacement. */
  replacing: boolean;
}

export interface DashboardMinistryOption {
  id: string;
  name: string;
}

/** An upcoming Shift of the volunteer's, with its Event and Ministry. */
export interface DashboardUpcomingAssignment extends DashboardAssignmentItem {
  eventId: string;
  eventTitle: string;
  ministryId: string;
  ministryName: string;
}

/** A Shift as a month's detail lists it. */
export interface DashboardMonthShift {
  assignmentId: string;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
  roleName: string;
  sectorName: string;
}

/** Published Assignments whose Shift starts in one Church month. */
export interface DashboardServingMonth {
  /** First day of the month. */
  month: CalendarDay;
  served: number;
  /** The served shifts behind the count, earliest first. */
  shifts: DashboardMonthShift[];
}

/** Shifts still ahead in one Church month. */
export interface DashboardScheduledMonth {
  /** First day of the month. */
  month: CalendarDay;
  /** Earliest first. */
  shifts: DashboardMonthShift[];
}

export interface VolunteerDashboard {
  nextAssignment: DashboardUpcomingAssignment | null;
  /** The first upcoming Shifts (capped), earliest first; the next one included. */
  upcomingAssignments: DashboardUpcomingAssignment[];
  unreadNotificationCount: number;
  /** The caller's own latest member Notifications (User + Active Church). */
  notificationPreview: Notification[];
  defaultMinistryId?: string;
  ministryOptions: DashboardMinistryOption[];
  /** The latest months up to the Church's current one, oldest first. */
  servingHistory: DashboardServingMonth[];
  /** Every month from the current one holding a Shift not yet started, oldest first. */
  scheduledByMonth: DashboardScheduledMonth[];
}

export interface VolunteerScheduleAssignment {
  assignmentId: string;
  eventId: string;
  eventTitle: string;
  shiftId: string;
  startTime: Instant;
  endTime: Instant;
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

/** One Ministry's part of one sent Cycle, published. */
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
  /** Absent for an unfilled place ('Open'). */
  volunteerDisplayName?: string;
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
  /** Distinct Volunteers holding a place. */
  people: number;
}

export interface AssignmentRosterGroup {
  sectorName: string;
  roleName: string;
  people: { name: string; isYou: boolean }[];
  openCount: number;
}

export interface AssignmentDetail {
  assignmentId: string;
  eventId: string;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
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

export interface GetDashboardInput {
  userId: UserId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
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

export interface IVolunteerManager {
  getDashboard(input: GetDashboardInput): Promise<VolunteerDashboard>;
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

export interface InCancelledScopeInput {
  /** The Assignment's or Shift's Event with its blocks; absent reads as live. */
  group: EventWithEventTimeBlocks | undefined;
  eventTimeBlockId: EventTimeBlockId;
}

export interface ServingMonthsInput {
  churchDay: CalendarDay;
  count: number;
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

export interface DbVolunteerManagerDependencies {
  volunteerRepo: VolunteerRepository;
  assignmentRepo: AssignmentRepository;
  swapRequestRepo: SwapRequestRepository;
  unavailableShiftRepo: UnavailableShiftRepository;
  notificationRepo: NotificationRepository;
  /** Each Module's rewording of its stored notices, applied to the preview. */
  notificationKinds: IInboxPageRewording<NotificationOwner>;
  cycleRepo: CycleRepository;
  eventRepo: EventRepository;
  shiftRepo: ShiftRepository;
  ministryRepo: MinistryRepository;
  participationRepo: MinistryParticipationRepository;
  roleRepo: RoleRepository;
  availabilityCheckRepo: AvailabilityCheckRepository;
  churchRepo: ChurchRepository;
  authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;
  unitOfWork: UnitOfWork;
  config: AppConfig;
}

export interface HasStartedInput {
  startTime: Instant;
  at: Instant;
}
