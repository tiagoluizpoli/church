import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

/**
 * One active Assignment on the moved scope, with the identities a clash row
 * shows. The Volunteer is null once its Person deleted their account (spec
 * #1545): the place stays filled and clashes with nobody.
 */
export interface MoveScopeAssignment {
  assignmentId: AssignmentId;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: ShiftId;
  volunteerId: VolunteerId | null;
  volunteerName: string | null;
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
