import type { ReactNode } from 'react';
import type { CycleBuilderAssignment } from '../../../hooks/use-cycle-builder';
import type { PickerVolunteer } from '../../../utils/builder/cycle-builder-candidate.types';
import type { MoveTarget } from '../assignment/assignment-picker';

export interface AssignmentButtonProps {
  assignment: CycleBuilderAssignment;
  shiftId: string;
  shiftLabel: string;
  shiftRequirementId: string;
  roleId: string;
  isUnavailable: boolean;
  isEditable?: boolean;
  onRemove: () => void;
  onSelect: (input: AssignmentButtonSelectInput) => void;
  pickerVolunteers: PickerVolunteer[];
  onFocus: () => void;
  moveTargets?: MoveTarget[];
  onMove?: (shiftRequirementId: string) => void;
}

export interface AssignmentButtonSelectInput {
  volunteerId: string;
  volunteerName?: string;
}

export interface AssignmentDragGripProps {
  assignment: CycleBuilderAssignment;
  shiftId: string;
  shiftRequirementId: string;
  roleId: string;
}

export interface AssignmentDropTargetProps {
  assignmentId: string;
  shiftId: string;
  shiftRequirementId: string;
  disabled: boolean;
  readOnly: boolean;
  children: ReactNode;
  /** The spot a Swap request is being covered on: its one outline. */
  covering?: boolean;
}

export interface FailedAssignmentWrite {
  failedWriteId: string;
  shiftId: string;
  shiftRequirementId: string;
  roleId: string;
  volunteerId: string;
  volunteerName: string;
  message: string;
}

export interface FailedAssignmentChipProps {
  failedWrite: FailedAssignmentWrite;
  isEditable?: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

export interface RoleFocusButtonProps {
  roleLabel: string;
  shiftRequirementId: string;
  isFocused: boolean;
  onToggleFocus: () => void;
}
