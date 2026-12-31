import type { UserId } from '../../branded-ids/user-id';

export interface AccountPhotoRemovalFailure {
  userId: UserId;
  /**
   * Why: the save it followed, or the one that failed. `put-failed`: storage
   * may hold a file it never confirmed; `save-unknown`: whether the save held
   * is unknown, so its files stay.
   */
  after:
    | 'replaced'
    | 'removed'
    | 'save-failed'
    | 'user-gone'
    | 'put-failed'
    | 'save-unknown';
  errorName: string;
}

/** Storage refused to delete a photo file; the save stands and the runbook removes it. */
export interface AccountPhotoLog {
  recordFileRemovalFailure(entry: AccountPhotoRemovalFailure): void;
}
