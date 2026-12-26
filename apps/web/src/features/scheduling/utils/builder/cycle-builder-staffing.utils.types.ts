import type { Instant } from '@lunalabs/time';
import type { CycleBuilderData } from '../../hooks/use-cycle-builder';

export interface RequirementCoverage {
  id: string;
  peopleNeeded: number;
}

export interface AssignmentCoverage {
  shiftRequirementId: string;
  status: string;
}

export interface CountCoveredPlacesInput {
  requirements: readonly RequirementCoverage[];
  assignments: readonly AssignmentCoverage[];
}

export interface CycleStaffingSummary {
  /** Active assignments standing against the cycle's included shifts. */
  filled: number;
  /** Places covered, capped per requirement; filled retains the actual Assignment total. */
  coveredPlaces: number;
  /** Headcount those shifts ask for. */
  required: number;
  /** Covered places / required, capped separately for each requirement. */
  percent: number;
}

export interface SummarizeCycleStaffingInput {
  data: CycleBuilderData;
  /** Count only the Shifts not yet started at this instant. */
  openAt?: Instant;
}

export interface CycleCountsSummary {
  eventCount: number;
  /** Included time blocks only — the same scope `summarizeCycleStaffing` uses. */
  eventTimeBlockCount: number;
  shiftCount: number;
  /** Active assignments across included shifts, i.e. `staffing.filled`. */
  assignedCount: number;
}

export interface SummarizeCycleCountsInput {
  data: CycleBuilderData;
  /** `summarizeCycleStaffing(...).filled` — passed in so the two summaries
   * don't each sum every shift's `assignedCount` themselves. */
  assignedCount: number;
}

export interface StaffingStatusClassesInput {
  percent: number;
  hasRequirement: boolean;
}

export interface StaffingStatusClasses {
  text: string;
  bar: string;
}
