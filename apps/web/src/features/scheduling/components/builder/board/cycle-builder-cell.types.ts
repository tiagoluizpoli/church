import type { now } from '@church/time';
import type { ReactNode } from 'react';
import type {
  CycleBuilderAssignment,
  CycleBuilderShiftSummary,
} from '../../../hooks/use-cycle-builder';
import type {
  PickerVolunteer,
  SuggestedVolunteer,
} from '../../../utils/builder/cycle-builder-candidate.types';
import type { FailedAssignmentWrite } from './cycle-builder-cell-parts';

export interface MoveAssignmentInput {
  assignmentId: string;
  shiftRequirementId: string;
}

export interface CycleBuilderCellProps {
  currentInstant?: ReturnType<typeof now>;
  shift: CycleBuilderShiftSummary;
  shiftRequirementId: string;
  roleId: string;
  roleLabel: string;
  displayRoleLabel?: string;
  peopleNeeded: number;
  assignments: CycleBuilderAssignment[];
  pickerVolunteers: PickerVolunteer[];
  suggestions: SuggestedVolunteer[];
  needsResponseSuggestions: SuggestedVolunteer[];
  eventTimeBlockLabel: string;
  selectedVolunteerId?: string;
  selectedVolunteerName?: string;
  isEditable?: boolean;
  /** True while the rail is ranking people for this shift×role. */
  isFocused?: boolean;
  /** The volunteer rail sits beside the board (xl+), read once by the board. */
  railIsBeside: boolean;
  /** Writes for this shift×role that the server rejected, kept on the board. */
  failedWrites?: FailedAssignmentWrite[];
  onFocus: () => void;
  onToggleFocus: () => void;
  onSelect: (input: CycleBuilderCellSelectInput) => void;
  onRemove: (assignmentId: string) => void;
  onMove?: (input: MoveAssignmentInput) => void;
  onRetryFailedWrite?: (failedWriteId: string) => void;
  onDismissFailedWrite?: (failedWriteId: string) => void;
}

export interface CycleBuilderCellCommitInput {
  volunteerId: string;
  volunteerName?: string;
  assignmentId?: string;
}

export interface CycleBuilderCellSelectInput {
  shiftId: string;
  shiftRequirementId: string;
  roleId: string;
  volunteerId: string;
  volunteerName?: string;
  assignmentId?: string;
  eventTimeBlockLabel?: string;
  unavailable?: boolean;
}

export interface RoleDropTargetProps {
  shiftId: string;
  shiftRequirementId: string;
  disabled: boolean;
  className: string;
  children: ReactNode;
  'data-selected-fit': string;
  'data-drop-target': string | undefined;
  'data-testid': string;
}
