import type { Instant } from '@lunalabs/time';
import type { AssignmentId } from '../../branded-ids/assignment-id';
import type { ShiftId } from '../../branded-ids/shift-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';

/** One active Assignment on the cancelled scope, with the facts N9 freezes. */
export interface CancellationScopeAssignment {
  assignmentId: AssignmentId;
  eventTimeBlockId: EventTimeBlockId;
  shiftId: ShiftId;
  /**
   * The Volunteer and its User, the N9 recipient; both null once the Person
   * deleted their account (spec #1545). The Assignment is still cancelled, and
   * nobody is told or counted for it.
   */
  volunteerId: VolunteerId | null;
  userId: UserId | null;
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
