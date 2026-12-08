import type {
  CycleBuilderData,
  CycleBuilderShiftSummary,
} from '../../hooks/use-cycle-builder';
import type {
  ServingAssignmentContext,
  SuggestedVolunteer,
} from './cycle-builder-candidate.types';

export interface ShiftAssignmentIndex {
  /** Active assignments per volunteer across the whole cycle (FR-017). */
  workload: Map<string, number>;
  timeZone: string;
  /**
   * Every active, shift-bound assignment grouped by volunteer, each carrying the
   * label of the shift×role it stands in. A cell only reads this for candidates
   * it has already excluded from its own shift, so "all of this volunteer's
   * assignments" and "their assignments *elsewhere*" are the same list there.
   */
  activeAssignmentsByVolunteerId: Map<string, ServingAssignmentContext[]>;
}

export interface BuildShiftAssignmentIndexInput {
  data: CycleBuilderData;
  timeZone: string;
}

export interface AssignedVolunteerIdsForShiftInput {
  shift: CycleBuilderShiftSummary;
}

export interface ShiftRoleCandidatesInput {
  shift: CycleBuilderShiftSummary;
  roleId: string;
  index: ShiftAssignmentIndex;
}

export interface ShiftRoleRecommendationsInput {
  shift: CycleBuilderShiftSummary;
  roleId: string;
  index: ShiftAssignmentIndex;
}

export interface ToSuggestionInput {
  volunteer: CycleBuilderShiftSummary['eligibleVolunteers'][number];
  status: SuggestedVolunteer['status'];
}

export interface AssignableFitsInput {
  shift: CycleBuilderShiftSummary;
  roleId: string;
  excludedVolunteerIds: Set<string> | null;
}
