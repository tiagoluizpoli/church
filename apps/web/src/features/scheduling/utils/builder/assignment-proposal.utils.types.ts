import type {
  CycleBuilderData,
  CycleBuilderShiftSummary,
} from '../../hooks/use-cycle-builder';
import type {
  GetAssignmentProposal200,
  GetAssignmentProposal200AdditionsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export type ProposalAddition = GetAssignmentProposal200AdditionsItem;

export interface ProposalExistingAssignee {
  assignmentId: string;
  /** Null: the Person who holds the place deleted their account (spec #1545). */
  volunteerId: string | null;
  name?: string;
}

export interface ProposalNeed {
  requirementId: string;
  roleName: string;
  sectorName: string;
  existing: ProposalExistingAssignee[];
  additions: ProposalAddition[];
  remaining: number;
}

export interface ProposalShift {
  shiftId: string;
  eventTitle: string;
  startTime: string;
  endTime: string;
  needs: ProposalNeed[];
}

export interface ProposalDay {
  /** CalendarDay in the Church Timezone. */
  day: string;
  /** Every staffed Shift of the day: the coverage denominator. */
  dayShifts: CycleBuilderShiftSummary[];
  /** Shifts the proposal touches: additions or places still open. */
  shifts: ProposalShift[];
}

export interface GroupProposalByDayInput {
  data: CycleBuilderData;
  proposal: GetAssignmentProposal200;
  timeZone: string;
}

export interface ProposalCoverage {
  required: number;
  before: number;
  after: number;
}

export interface CoverageOfInput {
  shifts: readonly CycleBuilderShiftSummary[];
  /** The additions that would be written. */
  additions: readonly ProposalAddition[];
}

export interface PercentOfInput {
  covered: number;
  required: number;
}

export interface IncludedShiftsInput {
  data: CycleBuilderData;
}

export interface ScheduleOrdinalsInput {
  data: CycleBuilderData;
  /** The additions that would be written. */
  additions: readonly ProposalAddition[];
}

export interface DatedAssignment {
  volunteerId: string;
  startTime: string;
  additionKey?: string;
}

export interface ScheduleLoad {
  /** Addition key → its place among its volunteer's Assignments here. */
  ordinals: Map<string, number>;
  /** The ordinal from which a pick is tagged. */
  heavyLoad: number;
  /** The load from which the tag turns strong. */
  severeLoad: number;
  /** Volunteer id → everything they would serve here once applied. */
  totals: Map<string, number>;
}
