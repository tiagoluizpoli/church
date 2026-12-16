import type { Instant } from '@lunalabs/time';
import type { AvailabilityCheckId } from '../../branded-ids/availability-check-id';
import type { UpcomingMembershipAssignment } from '../../upcoming-membership-assignments';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { MembershipLoss } from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type {
  TransferredEndPreviewAssignment,
  WithdrawnMinistryAssignments,
} from '@/modules/core/domain/membership-change-facts';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListUpcomingMembershipAssignmentsInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  loss: MembershipLoss;
  at: Instant;
  tx: TransactionContext;
}

export interface WithdrawMembershipChecksInput {
  churchId: ChurchId;
  membershipId: string;
  withdrawnAt: Date;
  tx: TransactionContext;
}

/** A check moved from the Volunteer's ended membership and reopened. */
export interface ReopenedCheck {
  checkId: AvailabilityCheckId;
  fromMinistryMembershipId: string;
}

export interface RestoreReopenedChecksInput {
  churchId: ChurchId;
  /** The membership an undone add made. */
  membershipId: string;
  checks: ReopenedCheck[];
  changedAt: Date;
  tx: TransactionContext;
}

export interface WithdrawTransferredAssignmentsInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  /** The transferring User: the audit actor and the Swap requests' closer. */
  actorId: UserId;
  correlationId: string;
  /** The transfer commit: the strict cut, and the write time. */
  withdrawnAt: Date;
  tx: TransactionContext;
}

export interface ListTransferredEndPreviewInput {
  volunteerId: VolunteerId;
  at: Date;
}

/** Scheduling's reads and writes for a Ministry Membership change, in the caller's transaction. */
export interface MembershipSchedulingRepository {
  /**
   * Active (`draft`/`pending`) Assignments of the Volunteer in the
   * Ministry on non-cancelled Events whose end is after `at`, unique and
   * ordered by Shift start then Assignment id.
   */
  listUpcomingMembershipAssignments(
    input: ListUpcomingMembershipAssignmentsInput,
  ): Promise<UpcomingMembershipAssignment[]>;
  /** Withdraws the membership's actionable checks in non-past Cycles; returns their ids. */
  withdrawMembershipChecks(
    input: WithdrawMembershipChecksInput,
  ): Promise<AvailabilityCheckId[]>;
  /** Moves each check still on the membership back to where it came from, withdrawn; returns their ids, sorted. */
  restoreReopenedChecks(input: RestoreReopenedChecksInput): Promise<string[]>;
  /**
   * Cancels the Volunteer's active Assignments whose event time block starts
   * after `withdrawnAt`, audits them, closes their open Swap requests as
   * covered and drops them from last-told snapshots. Returns them per
   * Ministry (in the order found), each ordered by Shift start.
   */
  withdrawTransferredAssignments(
    input: WithdrawTransferredAssignmentsInput,
  ): Promise<WithdrawnMinistryAssignments[]>;
  /** The Assignments `withdrawTransferredAssignments` would cancel at `at`, by event time block start. */
  listTransferredEndPreview(
    input: ListTransferredEndPreviewInput,
  ): Promise<TransferredEndPreviewAssignment[]>;
}
