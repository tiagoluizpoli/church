import type { Instant } from '@lunalabs/time';
import type {
  MoveClashCandidate,
  MoveScopeAssignment,
} from './event-move-staffing.types';
import type { EditProposal } from '@/modules/core/domain/services/planning/event-edit.types';
import type { InstantBounds } from '@/modules/core/domain/services/planning/event-move.types';

export interface AssertNoStaffedDropInput {
  proposal: EditProposal;
  /** The active Assignments of the edited Event. */
  scopeAssignments: MoveScopeAssignment[];
}

export interface ProposeShiftBoundsInput {
  previousBlock: InstantBounds;
  proposedBlock: InstantBounds;
  shift: InstantBounds;
  now: Instant;
}

export interface FollowInput {
  instant: Instant;
}

export interface FindEditClashesInput {
  proposal: EditProposal;
  /** The active Assignments of the edited Event. */
  scopeAssignments: MoveScopeAssignment[];
  /** Must exclude every Assignment of the edited Event. */
  candidates: MoveClashCandidate[];
  now: Instant;
}

export interface ProposedAssignment {
  assignment: MoveScopeAssignment;
  bounds: InstantBounds;
}
