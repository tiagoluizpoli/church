import type { EditProposal } from '../planning/event-edit.types';
import type { MoveScopeAssignment } from '../planning/event-move.types';

export interface AssertNoStaffedDropInput {
  proposal: EditProposal;
  /** The active Assignments of the edited Event. */
  scopeAssignments: MoveScopeAssignment[];
}
