import type { Instant } from '@lunalabs/time';
import type {
  AssignmentId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type { Event } from '../../entities/event';
import type {
  CancellationScope,
  ResolvedCancellationScope,
} from '../planning/event-cancellation.types';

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
  scope: CancellationScope;
  event: Event;
  resolved: ResolvedCancellationScope;
  assignments: CancellationScopeAssignment[];
  ministries: CancellationMinistry[];
}
