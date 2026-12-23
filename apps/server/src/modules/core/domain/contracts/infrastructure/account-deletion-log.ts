import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';

/**
 * The one line a restore needs (W7): who went, when, by whom, and any
 * Church deleted with them. Never a name or an address.
 */
export interface AccountDeletionEntry {
  userId: UserId;
  deletedAt: string;
  /** The person themselves, or the operator command (ticket 6). */
  by: 'person' | 'operator';
  deletedChurchIds: ChurchId[];
}

export interface AccountDeletionEmailFailure {
  userId: UserId;
  errorName: string;
}

export interface AccountDeletionLog {
  recordDeletion(entry: AccountDeletionEntry): void;
  /** The final email failed; the deletion stands. */
  recordEmailFailure(entry: AccountDeletionEmailFailure): void;
}
