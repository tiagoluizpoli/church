import type { CycleBuilderQueryData } from '@/features/scheduling/hooks/use-cycle-builder.optimistic';
import type { CountedEventTimeBlock } from '@/features/scheduling/utils/shift-verdict.types';
import type {
  CreateParticipationAssignmentBody,
  GetCycleBuilderData200EventsItemEventTimeBlocksItemShiftsItemAssignmentsItem,
  MoveParticipationAssignmentBody,
  ReassignParticipationAssignmentBody,
} from '@/infrastructure/api/churchAPI.schemas';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

export interface UseCycleBuilderParams {
  cycleId: string;
  ministryId: string;
}

export interface CreateCycleAssignmentParams {
  shiftId: string;
  body: CreateParticipationAssignmentBody;
}

export interface ReassignCycleAssignmentParams {
  assignmentId: string;
  body: ReassignParticipationAssignmentBody;
}

export interface MoveCycleAssignmentParams {
  assignmentId: string;
  body: MoveParticipationAssignmentBody;
}

export interface OptimisticUpdateInput {
  data: CycleBuilderQueryData;
}

export interface CycleBuilderOptimisticContext {
  previous?: CycleBuilderQueryData;
}

export interface ApplyOptimisticInput {
  update: (input: OptimisticUpdateInput) => CycleBuilderQueryData;
}

export interface RollbackOptimisticInput {
  context?: CycleBuilderOptimisticContext;
}

export interface CycleBuilderRequirementSummary {
  id: string;
  roleId: string;
  sectorName: string;
  sectorId?: string;
  peopleNeeded: number;
}

export interface CycleBuilderEligibleVolunteerSummary {
  volunteerId: string;
  volunteerName: string;
  photoUrl?: string | null;
  answerState: 'available' | 'unanswered' | 'not_asked' | 'unavailable';
  conflict: {
    assignmentId: string;
    ministryName: string;
    eventTitle: string;
    startTime: string;
    endTime: string;
  } | null;
  lastServedAt?: string;
  qualifiedRoleIds: string[];
  ministryAccessLevel: AssigneeMembership['ministryAccessLevel'];
}

export interface CycleBuilderAssignmentDetails {
  volunteerName?: string;
  membership?: AssigneeMembership;
}

export interface AssignmentDetailsOfInput {
  /** Null: the Person who held the place deleted their account. */
  volunteerId: string | null;
  volunteerNames: Map<string, string>;
  volunteerMemberships: Map<string, AssigneeMembership>;
}

export interface PeopleNeededShift {
  requirements: CycleBuilderRequirementSummary[];
}

export interface AssignedCountAssignment {
  status: string;
}

export interface AssignedCountShift {
  assignments: AssignedCountAssignment[];
}

export interface PeopleNeededEventTimeBlock extends CountedEventTimeBlock {
  shifts: PeopleNeededShift[];
}

export interface AssignedCountEventTimeBlock extends CountedEventTimeBlock {
  shifts: AssignedCountShift[];
}

export interface CycleBuilderShiftSummary {
  shiftId: string;
  eventTimeBlockId: string;
  label?: string;
  startTime: string;
  endTime: string;
  /** Its time block or Event was cancelled: read-only, asks for nobody. */
  cancelled: boolean;
  peopleNeeded: number;
  assignedCount: number;
  requirements: CycleBuilderRequirementSummary[];
  assignments: CycleBuilderAssignment[];
  eligibleVolunteerCount: number;
  eligibleVolunteers: CycleBuilderEligibleVolunteerSummary[];
}

export type CycleBuilderAssignment =
  GetCycleBuilderData200EventsItemEventTimeBlocksItemShiftsItemAssignmentsItem &
    CycleBuilderAssignmentDetails;

export interface CycleBuilderEventTimeBlockSummary {
  eventTimeBlockId: string;
  label?: string;
  startTime: string;
  endTime: string;
  included: boolean;
  /** The time block or its Event was cancelled. */
  cancelled: boolean;
  peopleNeeded: number;
  assignedCount: number;
  shiftCount: number;
  shifts: CycleBuilderShiftSummary[];
}

export interface CycleBuilderEventSummary {
  participationId: string;
  state: string;
  eventId: string;
  title: string;
  start: string;
  end: string;
  status: string;
  fillRatio: number;
  peopleNeeded: number;
  assignedCount: number;
  eventTimeBlockCount: number;
  eventTimeBlocks: CycleBuilderEventTimeBlockSummary[];
}

export interface CycleBuilderData {
  affectedVolunteerCount?: number;
  events: CycleBuilderEventSummary[];
  assignments: CycleBuilderAssignment[];
  roles: CycleBuilderRoleOption[];
}

export interface CycleBuilderRoleOption {
  id: string;
  name: string;
}
