import type { MinistryId } from './branded-ids/ministry-id';
import type { NotificationEnqueueDataOf } from './notification-kinds';

/** Facts Core writes into the change's identity audit details as given, never reading them. */
export type MembershipAuditFacts = Readonly<Record<string, unknown>>;

/** A transferred end's withdrawn Assignments in one Ministry, as their actual Shifts. */
export interface WithdrawnMinistryAssignments {
  ministryId: MinistryId;
  assignments: NonNullable<
    NotificationEnqueueDataOf<'transfer_ministry_digest'>['withdrawnAssignments']
  >;
}

/** One Assignment a transferred end would withdraw, for the transfer preview. */
export interface TransferredEndPreviewAssignment {
  assignmentId: string;
  eventName: string;
  /** What a Volunteer Transfer shows, by its block-start cut. */
  eventTimeBlockStart: Date;
  /** What an account deletion shows, by its Shift-start cut (spec #1545, sections 4 and 9). */
  shiftStart: Date;
  roleName: string;
}
