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
  eventName: string;
  eventTimeBlockStart: Date;
  roleName: string;
}
