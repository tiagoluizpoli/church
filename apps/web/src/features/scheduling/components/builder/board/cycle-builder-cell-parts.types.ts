import type { ReactNode } from 'react';
import type {
  CycleBuilderAssignment,
  CycleBuilderShiftSummary,
} from '../../../hooks/use-cycle-builder';
import type { MoveTarget } from '../assignment/assignment-picker';

export interface AssignmentButtonProps {
  assignment: CycleBuilderAssignment;
  /** Its picker ranks this Shift's people once opened. */
  shift: CycleBuilderShiftSummary;
  shiftLabel: string;
  shiftRequirementId: string;
  roleId: string;
  isUnavailable: boolean;
  isEditable?: boolean;
  onRemove: () => void;
  onSelect: (input: AssignmentButtonSelectInput) => void;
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

export interface SplitChipProps {
  /** The chip's Assignment: with an open Swap request, its tag is the right half. */
  assignmentId: string;
  /** Names the split for assistive tech. */
  volunteerName: string;
  isUnavailable?: boolean;
  children: ReactNode;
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
  /** Nothing to rank people for: the role is only named. */
  readOnly?: boolean;
  roleLabel: string;
  shiftRequirementId: string;
  isFocused: boolean;
  onToggleFocus: () => void;
}
