import type { ObjectStorage } from '@lunalabs/file-storage';
import type { UserId } from '../../branded-ids/user-id';

export interface AccountPhotoUrlInput {
  objectStorage: Pick<ObjectStorage, 'publicUrl'>;
  userId: UserId;
  /** What the User's `image` holds, which may be anything. */
  key: string | null | undefined;
}
