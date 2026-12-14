import type { Instant } from '@lunalabs/time';
import type {
  AvailabilityCheckId,
  ChurchId,
  MinistryId,
  VolunteerId,
} from '../../branded-ids';
import type { UpcomingMembershipAssignment } from '../../upcoming-membership-assignments';
import type { TransactionContext } from './transaction-context';
import type { MembershipLoss } from '@/domain/contracts/application/ministry-membership-change';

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
}
