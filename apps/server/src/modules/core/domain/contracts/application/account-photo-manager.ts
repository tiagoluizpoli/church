import type { ObjectStorage } from '@lunalabs/file-storage';
import type { UserId } from '../../branded-ids/user-id';
import type { AccountPhotoRepository } from '@/modules/core/domain/contracts/infrastructure/account-photo.repository';
import type {
  AccountPhotoLog,
  AccountPhotoRemovalFailure,
} from '@/modules/core/domain/contracts/infrastructure/account-photo-log';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface AccountPhotoOwnerInput {
  userId: UserId;
}

export interface UploadAccountPhotoInput extends AccountPhotoOwnerInput {
  /** The file as sent, at most 5 MB: the route stops reading past that. */
  bytes: Uint8Array;
}

/** The caller's own photo, by its address; null when they have none. */
export interface AccountPhoto {
  photoUrl: string | null;
}

/** Saved, or the User was gone by the time the save took the lock. */
export type AccountPhotoSaveOutcome =
  | ({ kind: 'saved' } & AccountPhoto)
  | { kind: 'gone' };

/** The caller's own Account photo (spec #1773, sections 4 and 5), outside any Church. */
export interface IAccountPhotoManager {
  read(input: AccountPhotoOwnerInput): Promise<AccountPhoto>;
  upload(input: UploadAccountPhotoInput): Promise<AccountPhotoSaveOutcome>;
  remove(input: AccountPhotoOwnerInput): Promise<AccountPhotoSaveOutcome>;
}

export interface DbAccountPhotoManagerDependencies {
  unitOfWork: UnitOfWork;
  repository: AccountPhotoRepository;
  objectStorage: Pick<ObjectStorage, 'put' | 'delete' | 'publicUrl'>;
  photoLog: AccountPhotoLog;
}

export interface SavePhotoKeyInput extends AccountPhotoOwnerInput {
  /** Already in storage; null for "Remover foto". */
  key: string | null;
}

export interface PhotoUrlInput extends AccountPhotoOwnerInput {
  key: string | null;
}

export interface RemovePhotoFileInput extends AccountPhotoOwnerInput {
  key: string;
  after: AccountPhotoRemovalFailure['after'];
}
