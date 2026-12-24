import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';

/**
 * The one line a restore needs (W7): who went, when, by whom, and any
 * Church deleted with them. Never a name or an address.
 */
export interface AccountDeletionEntry {
  userId: UserId;
  deletedAt: string;
  /** The person themselves, or the Platform Operator's command. */
  by: 'person' | 'operator';
  deletedChurchIds: ChurchId[];
}

export interface AccountDeletionEmailFailure {
  userId: UserId;
  errorName: string;
}

export interface AccountDeletionLogoRemovalFailure {
  userId: UserId;
  /** A Church deleted whole whose logo files are left in storage. */
  churchId: ChurchId;
  errorName: string;
}

export interface AccountDeletionPhotoRemovalFailure {
  /** Whose Account photo files are left under `public/users/{userId}/`. */
  userId: UserId;
  errorName: string;
}

export interface AccountDeletionLog {
  recordDeletion(entry: AccountDeletionEntry): void;
  /** The final email failed; the deletion stands. */
  recordEmailFailure(entry: AccountDeletionEmailFailure): void;
  /** Storage refused after the commit; the deletion stands and the runbook removes them. */
  recordLogoRemovalFailure(entry: AccountDeletionLogoRemovalFailure): void;
  /** The same for the person's Account photo files. */
  recordPhotoRemovalFailure(entry: AccountDeletionPhotoRemovalFailure): void;
}
