import type { CalendarDay, Instant } from '@lunalabs/time';
import type { AvailabilityCheckId } from '../../branded-ids/availability-check-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type {
  AvailabilityCheck,
  AvailabilityCheckState,
} from '../../entities/availability-check';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListActiveMembershipsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface ActiveMinistryMembership {
  ministryMembershipId: string;
  volunteerId: VolunteerId;
  userId: UserId;
  volunteerName: string;
}

export interface ListChecksByCycleInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryMembershipIds?: string[];
  tx?: TransactionContext;
}

export interface NewAvailabilityCheckInput {
  cycleId: CycleId;
  ministryMembershipId: string;
}

export interface CreateChecksInput {
  churchId: ChurchId;
  checks: NewAvailabilityCheckInput[];
  tx?: TransactionContext;
}

export interface GetCheckContextInput {
  /** Serialize answers so concurrent pending requests stamp confirmation once. */
  lockForAnswer?: boolean;
  churchId: ChurchId;
  checkId: AvailabilityCheckId;
  tx?: TransactionContext;
}

/** Check + everything its membership implies, resolved in one query. */
export interface CheckContext {
  readOnly: boolean;
  answerBy: CalendarDay | null;
  check: AvailabilityCheck;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  ministryName: string;
  cycleName: string;
  /** Church timezone for date-only (whole-day) expansion. */
  timeZone: string;
}

export interface CountChecksByVolunteerInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  tx?: TransactionContext;
}

export interface ListChecksByVolunteerInput
  extends CountChecksByVolunteerInput {
  /** Omitted: every state. */
  state?: AvailabilityCheckState;
}

/** One entry per state the Volunteer has a check in. */
export interface CheckStateCountRow {
  state: AvailabilityCheckState;
  checkCount: number;
}

/**
 * Which of the scope's Shifts: `held-roles` keeps those needing a Role the
 * membership holds. Read projections use it; legacy writes keep `any-role`.
 */
export type CheckShiftSelection = 'held-roles' | 'any-role';

export interface ListCheckShiftsInput {
  /** Omitted: `any-role`. */
  shifts?: CheckShiftSelection;
  churchId: ChurchId;
  checkId: AvailabilityCheckId;
  tx?: TransactionContext;
}

export interface ListCheckShiftsByChecksInput {
  /** Omitted: `any-role`. */
  shifts?: CheckShiftSelection;
  /** Only Shifts with an open spot (`CheckShiftRow.openSpot`). */
  openSpotOnly?: boolean;
  churchId: ChurchId;
  checkIds: AvailabilityCheckId[];
  tx?: TransactionContext;
}

export interface CheckShiftOfCheckRow extends CheckShiftRow {
  availabilityCheckId: AvailabilityCheckId;
}

/** A shift inside the check's scope (its membership ministry × its cycle). */
export interface CheckShiftRow {
  published: boolean;
  /**
   * Has an unfilled spot (a ShiftRequirement with fewer live Assignments than
   * it needs) and has not started, read in SQL. After publishing it keeps the
   * Shift answerable for a not-confirmed check.
   */
  openSpot: boolean;
  /** On the published schedule for this Shift; always false before publishing. */
  assigned: boolean;
  shiftId: ShiftId;
  eventId: EventId;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
  label?: string;
}

export interface ListMinistryLeaderVolunteerIdsInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx?: TransactionContext;
}

export interface MinistryLeaderRow {
  ministryId: MinistryId;
  volunteerId: VolunteerId;
}

export interface ConfirmCheckInput {
  churchId: ChurchId;
  checkId: AvailabilityCheckId;
  confirmedAt: Date;
  tx?: TransactionContext;
}

/** One Schedule: a Ministry's part of a Cycle. */
export interface ScheduleScopeInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  tx?: TransactionContext;
}

export interface ListEligibleMembershipsInput extends ScheduleScopeInput {
  /** Only these memberships; omitted: every one of the Ministry. */
  ministryMembershipIds?: string[];
}

export interface ListAskedCycleIdsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

export interface ListMembershipChecksInput {
  churchId: ChurchId;
  cycleId: CycleId;
  ministryMembershipIds: string[];
  tx?: TransactionContext;
}

/** A membership's one check in a Cycle, withdrawn or not. */
export interface MembershipCheckRow {
  checkId: AvailabilityCheckId;
  ministryMembershipId: string;
  withdrawn: boolean;
}

export interface ReopenChecksInput {
  churchId: ChurchId;
  checkIds: AvailabilityCheckId[];
  tx?: TransactionContext;
}

export interface MoveWithdrawnChecksInput {
  churchId: ChurchId;
  cycleId: CycleId;
  /** Active Ministry Memberships with no check in the Cycle. */
  ministryMembershipIds: string[];
  tx?: TransactionContext;
}

/** A withdrawn check moved to a Volunteer's newer Ministry Membership. */
export interface MovedCheckRow {
  checkId: AvailabilityCheckId;
  /** Where it sits now. */
  ministryMembershipId: string;
  /** The ended membership it came from. */
  fromMinistryMembershipId: string;
}

export interface WithdrawChecksInput extends ReopenChecksInput {
  withdrawnAt: Date;
}

export interface CreateAskRecordInput extends ScheduleScopeInput {
  askedAt: Date;
  answerBy?: CalendarDay;
}

export interface SetAnswerByInput extends ScheduleScopeInput {
  answerBy: CalendarDay | null;
}

export interface AskRecordRow {
  lastRemindedAt: Instant | null;
}

export interface StampRemindedInput extends ScheduleScopeInput {
  remindedAt: Date;
}

export interface CheckMarkCountRow {
  availabilityCheckId: AvailabilityCheckId;
  unavailableShiftCount: number;
}

export interface RelevantShiftTotalRow {
  ministryMembershipId: string;
  shiftCount: number;
}

export interface ServedShiftRow {
  eventId: EventId;
  eventTimeBlockId: EventTimeBlockId;
  eventTimeBlockStartsAt: Instant;
  flagged: boolean;
}

export interface RoleWithoutHolderRow {
  roleId: RoleId;
  roleName: string;
  shiftCount: number;
}

/**
 * The actionable reads (`getCheckContext`, `listByVolunteer`, `countByVolunteer`, `listByCycle`,
 * `confirm`) see only checks that are not withdrawn, and the first two only
 * on an active Ministry Membership. Inside a transaction,
 * `listActiveMemberships`, `listEligibleMemberships` and `getCheckContext`
 * share-lock the memberships they return, serializing with Remove from
 * Ministry.
 *
 * The Schedule reads count a Shift when the Ministry serves it in the Cycle (a
 * non-cancelled Event) and a ShiftRequirement of it names a Role the
 * membership holds, however many requirements match.
 */
export interface AvailabilityCheckRepository {
  listActiveMemberships(
    input: ListActiveMembershipsInput,
  ): Promise<ActiveMinistryMembership[]>;
  /** Active memberships holding a Role that a served Shift needs. */
  listEligibleMemberships(
    input: ListEligibleMembershipsInput,
  ): Promise<ActiveMinistryMembership[]>;
  /** Cycles, by id, where the Ministry has an ask record and the Cycle is Sent. */
  listAskedCycleIds(input: ListAskedCycleIdsInput): Promise<CycleId[]>;
  /** The memberships' checks in the Cycle, withdrawn ones included. */
  listMembershipChecks(
    input: ListMembershipChecksInput,
  ): Promise<MembershipCheckRow[]>;
  /**
   * Back to not confirmed yet: clears the withdrawal, the confirmation and its
   * time, keeping the UnavailableShift answers. Returns the ids it reopened,
   * skipping any check that is not withdrawn.
   */
  reopenChecks(input: ReopenChecksInput): Promise<AvailabilityCheckId[]>;
  /**
   * Per given membership, moves its Volunteer's latest withdrawn check of
   * the Cycle from another membership of the same Ministry onto it, still
   * withdrawn, answers kept: a rejoin keeps one check per (Cycle, Ministry
   * Membership). Memberships with no such check are left out.
   */
  moveWithdrawnChecks(
    input: MoveWithdrawnChecksInput,
  ): Promise<MovedCheckRow[]>;
  /** Withdraws the checks not withdrawn yet, keeping state and answers; returns their ids. */
  withdrawChecks(input: WithdrawChecksInput): Promise<AvailabilityCheckId[]>;
  createAskRecord(input: CreateAskRecordInput): Promise<void>;
  /** The Schedule's ask record; null until it is asked. */
  findAskRecord(input: ScheduleScopeInput): Promise<AskRecordRow | null>;
  stampReminded(input: StampRemindedInput): Promise<void>;
  /** Whether the Schedule had an ask record to write to. */
  setAnswerBy(input: SetAnswerByInput): Promise<boolean>;
  /** Per non-withdrawn check of the Schedule, including zero counts. */
  listCheckMarkCounts(input: ScheduleScopeInput): Promise<CheckMarkCountRow[]>;
  /** Per active membership of the Ministry, including zero totals. */
  listRelevantShiftTotals(
    input: ScheduleScopeInput,
  ): Promise<RelevantShiftTotalRow[]>;
  /** The Schedule's Deadline; `null` without one or before the Ask. */
  findAnswerBy(input: ScheduleScopeInput): Promise<CalendarDay | null>;
  /** One row per served Shift, earliest block first; flagged when it names no Role. */
  listServedShifts(input: ScheduleScopeInput): Promise<ServedShiftRow[]>;
  /** Roles a served Shift needs and no active membership holds, by name. */
  listRolesWithoutHolders(
    input: ScheduleScopeInput,
  ): Promise<RoleWithoutHolderRow[]>;
  listByCycle(input: ListChecksByCycleInput): Promise<AvailabilityCheck[]>;
  createMany(input: CreateChecksInput): Promise<AvailabilityCheck[]>;
  /** Throws `NotFoundError` unless the check is actionable. */
  getCheckContext(input: GetCheckContextInput): Promise<CheckContext>;
  listByVolunteer(input: ListChecksByVolunteerInput): Promise<CheckContext[]>;
  /** The checks `listByVolunteer` reads with no `state`, counted per state. */
  countByVolunteer(
    input: CountChecksByVolunteerInput,
  ): Promise<CheckStateCountRow[]>;
  listCheckShifts(input: ListCheckShiftsInput): Promise<CheckShiftRow[]>;
  /** `listCheckShifts` for several checks in one read, in the same order. */
  listCheckShiftsByChecks(
    input: ListCheckShiftsByChecksInput,
  ): Promise<CheckShiftOfCheckRow[]>;
  listMinistryLeaderVolunteerIds(
    input: ListMinistryLeaderVolunteerIdsInput,
  ): Promise<MinistryLeaderRow[]>;
  confirm(input: ConfirmCheckInput): Promise<void>;
}
