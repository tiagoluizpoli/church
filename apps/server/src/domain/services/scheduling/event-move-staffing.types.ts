import type { Instant } from '@lunalabs/time';
import type {
  AssignmentId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  VolunteerId,
} from '../../branded-ids';

/** One active Assignment on the moved scope, with the identities a clash row shows. */
export interface MoveScopeAssignment {
  assignmentId: AssignmentId;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: ShiftId;
  volunteerId: VolunteerId;
  volunteerName: string;
  ministryId: MinistryId;
  ministryName: string;
  /** The Shift bounds before the move. */
  shiftStart: Instant;
  shiftEnd: Instant;
}

/** An active Assignment outside the moved scope that a moved one could overlap. */
export interface MoveClashCandidate {
  volunteerId: VolunteerId;
  shiftStart: Instant;
  shiftEnd: Instant;
}

/** A moved Assignment that would overlap another active Assignment of the same Volunteer. */
export interface MoveClash {
  assignmentId: AssignmentId;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: ShiftId;
  volunteerId: VolunteerId;
  volunteerName: string;
  ministryId: MinistryId;
  ministryName: string;
  /** The Shift bounds after the move. */
  proposedStart: Instant;
  proposedEnd: Instant;
}

export interface FindMoveClashesInput {
  deltaMs: number;
  scopeAssignments: MoveScopeAssignment[];
  /** Must already exclude every Assignment of the moved scope. */
  candidates: MoveClashCandidate[];
}
