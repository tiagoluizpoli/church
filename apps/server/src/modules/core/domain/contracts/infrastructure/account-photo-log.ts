import type { UserId } from '../../branded-ids/user-id';

export interface AccountPhotoRemovalFailure {
  userId: UserId;
  /** Why: the save it followed, or the one that failed. */
  after: 'replaced' | 'removed' | 'save-failed' | 'user-gone';
  errorName: string;
}

/** Storage refused to delete a photo file; the save stands and the runbook removes it. */
export interface AccountPhotoLog {
  recordFileRemovalFailure(entry: AccountPhotoRemovalFailure): void;
}
