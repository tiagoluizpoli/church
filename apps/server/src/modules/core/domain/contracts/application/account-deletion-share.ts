import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransferredEndPreviewAssignment } from '../../membership-change-facts';
import type { AccountDeletionRepository } from '@/modules/core/domain/contracts/infrastructure/account-deletion.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** The person whose account goes, and the Churches the deletion found them in. */
export interface AccountDeletionSubject {
  userId: UserId;
  /**
   * Every Church where they are a member, have a Volunteer profile or have a
   * pending invitation, in ID order.
   */
  churchIds: ChurchId[];
}

export interface LockAccountDeletionShareInput extends AccountDeletionSubject {
  tx: TransactionContext;
}

export interface RefuseAccountDeletionInput extends AccountDeletionSubject {
  /** Absent for the screen's read; the deletion asks again under its locks. */
  tx?: TransactionContext;
}

export interface DescribeAccountDeletionShareInput
  extends AccountDeletionSubject {
  /** Read now, without a transaction: the screen's view, decided again on delete. */
  at: Instant;
}

export interface DeleteAccountShareInput extends AccountDeletionSubject {
  /** The name the logs keep for a year. */
  name: string;
  /** The deletion's one Instant: its cut and its write time. */
  at: Instant;
  /** Ties the rows the deletion writes together. */
  correlationId: string;
  tx: TransactionContext;
}

export interface DeleteWholeChurchShareInput {
  /** A Church deleted whole with the account (W8), its row not yet gone. */
  churchId: ChurchId;
  tx: TransactionContext;
}

/** Why the account can't be deleted now. Nothing is changed. */
export interface AccountDeletionRefusal {
  /** The Module that refuses. */
  module: string;
  /**
   * Its reason. Core's: `church-owner`, `sole-member-owner` (the Owner is the
   * Church's only member, which only the operator command may delete whole),
   * `platform-operator`, and `not-sole-member` (a Church the operator named
   * to delete whole that has another member by then).
   */
  reason: string;
  /** The Church it is about; null for the platform's own. */
  churchId: ChurchId | null;
}

/** What one Module's share does in one Church, for the screen; it fills only its own fields. */
export interface AccountDeletionChurchPart {
  churchId: ChurchId;
  module: string;
  /** Core: the Ministries whose membership goes. */
  endedMinistries?: string[];
  /** Core: the Ministries left with no leader. */
  leaderlessMinistries?: string[];
  /** Scheduling: the Assignments whose Shift hasn't started. */
  withdrawnAssignments?: TransferredEndPreviewAssignment[];
}

/**
 * The account-deletion extension point (spec #1545, section 1), the part
 * that acts beside each Module's declaration of its tables. Core, Scheduling
 * and the Supporting Modules answer it, and every later Module does. It is
 * asked whether the Module is on, off or locked.
 */
export interface IAccountDeletionShare {
  readonly module: string;
  /** Its locks, after the Church locks and before the User row. */
  lock(input: LockAccountDeletionShareInput): Promise<void>;
  /** Its refusals; empty lets the deletion go on. */
  refuse(input: RefuseAccountDeletionInput): Promise<AccountDeletionRefusal[]>;
  /** What it does in each Church, for the screen. */
  describe(
    input: DescribeAccountDeletionShareInput,
  ): Promise<AccountDeletionChurchPart[]>;
  /** Its share of the deletion, in the one transaction; a throw undoes it all. */
  delete(input: DeleteAccountShareInput): Promise<void>;
  /**
   * W8: what of a Church deleted whole must go before its row, which the
   * cascade from the Church cannot take. Under the share's locks, in the one
   * transaction. Absent: the cascade takes all of it.
   */
  deleteChurch?(input: DeleteWholeChurchShareInput): Promise<void>;
}

/** What Core's and the Notifications share are built from. */
export interface CoreAccountDeletionShareDependencies {
  repository: AccountDeletionRepository;
}
