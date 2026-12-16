import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { EventTimeBlockId } from '../../branded-ids/event-time-block-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';

/** One active Assignment on the cancelled scope, with the facts N9 freezes. */
export interface CancellationScopeAssignment {
  assignmentId: AssignmentId;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: ShiftId;
  volunteerId: VolunteerId;
  /** The Volunteer's User: the N9 recipient. */
  userId: UserId;
  ministryId: MinistryId;
  ministryName: string;
  roleName: string;
  sectorName: string;
  shiftStart: Instant;
  shiftEnd: Instant;
  /**
   * Already visible to the Volunteer: pending in a published
   * Schedule. Only these are told (N9) and counted.
   */
  published: boolean;
  /** Carries an open SwapRequest that cancellation closes as covered. */
  openSwapRequest: boolean;
}

/** A Ministry participating in the cancelled scope (opted into or staffing it). */
export interface CancellationMinistry {
  id: MinistryId;
  name: string;
}

export interface SummarizeCancellationImpactInput {
  assignments: CancellationScopeAssignment[];
  ministries: CancellationMinistry[];
}
