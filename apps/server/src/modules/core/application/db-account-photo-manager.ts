import { randomUUID } from 'node:crypto';
import type { ObjectStorage } from '@lunalabs/file-storage';
import {
  ACCOUNT_PHOTO_CACHE_CONTROL,
  ACCOUNT_PHOTO_CONTENT_TYPE,
  ACCOUNT_PHOTO_MAX_INPUT_PIXELS,
  ACCOUNT_PHOTO_MAX_LONGEST_SIDE,
  accountPhotoDimensionRefusal,
  accountPhotoKey,
  isAccountPhotoKey,
} from '../domain/account-photo';
import type {
  AccountPhoto,
  AccountPhotoOwnerInput,
  AccountPhotoSaveOutcome,
  DbAccountPhotoManagerDependencies,
  IAccountPhotoManager,
  RemovePhotoFileInput,
  SavePhotoKeyInput,
  UploadAccountPhotoInput,
} from '../domain/contracts/application/account-photo-manager';
import type { ImageRules } from '../domain/contracts/application/image-pipeline';
import type {
  AccountPhotoRepository,
  StoredAccountPhoto,
} from '../domain/contracts/infrastructure/account-photo.repository';
import type { AccountPhotoLog } from '../domain/contracts/infrastructure/account-photo-log';
import {
  AccountPhotoNotSquareError,
  AccountPhotoTooLargeError,
  AccountPhotoTooSmallError,
  AccountPhotoUnsupportedTypeError,
} from '../domain/errors/account-photo';
import { accountPhotoUrl } from './account-photo-url';
import { normaliseImage } from './image-pipeline';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** One square WebP of at most 256 px, without metadata (spec #1773, section 3). */
const ACCOUNT_PHOTO_RULES: ImageRules = {
  refuseSides(sides) {
    const refusal = accountPhotoDimensionRefusal(sides);
    if (refusal === 'ACCOUNT_PHOTO_TOO_SMALL') {
      return new AccountPhotoTooSmallError();
    }
    if (refusal === 'ACCOUNT_PHOTO_NOT_SQUARE') {
      return new AccountPhotoNotSquareError();
    }
    return null;
  },
  maxLongestSide: ACCOUNT_PHOTO_MAX_LONGEST_SIDE,
  maxInputPixels: ACCOUNT_PHOTO_MAX_INPUT_PIXELS,
  format: 'webp',
  tooLarge: () => new AccountPhotoTooLargeError(),
  unsupportedType: () => new AccountPhotoUnsupportedTypeError(),
};

/**
 * The caller's own Account photo. Storage is never called inside the
 * transaction: the new file is written before it, the old one deleted after
 * the commit, and the file just written deleted when the save fails or finds
 * no User (spec #1773, section 5).
 */
export class DbAccountPhotoManager implements IAccountPhotoManager {
  private readonly unitOfWork: UnitOfWork;
  private readonly repository: AccountPhotoRepository;
  private readonly objectStorage: Pick<
    ObjectStorage,
    'put' | 'delete' | 'publicUrl'
  >;
  private readonly photoLog: AccountPhotoLog;

  constructor({
    unitOfWork,
    repository,
    objectStorage,
    photoLog,
  }: DbAccountPhotoManagerDependencies) {
    this.unitOfWork = unitOfWork;
    this.repository = repository;
    this.objectStorage = objectStorage;
    this.photoLog = photoLog;
  }

  async read({ userId }: AccountPhotoOwnerInput): Promise<AccountPhoto> {
    const stored = await this.repository.findKey({ userId });
    const photoUrl = accountPhotoUrl({
      objectStorage: this.objectStorage,
      userId,
      key: stored?.key,
    });
    return { photoUrl };
  }

  async upload({
    userId,
    bytes,
  }: UploadAccountPhotoInput): Promise<AccountPhotoSaveOutcome> {
    const webp = await normaliseImage({ bytes, rules: ACCOUNT_PHOTO_RULES });
    const key = accountPhotoKey({ userId, photoId: randomUUID() });
    await this.objectStorage
      .put({
        key,
        body: webp,
        contentType: ACCOUNT_PHOTO_CONTENT_TYPE,
        cacheControl: ACCOUNT_PHOTO_CACHE_CONTROL,
      })
      .catch(async (error: unknown) => {
        // Storage may have kept it though its answer was lost: no row names it.
        await this.removeFile({ userId, key, after: 'put-failed' });
        throw error;
      });
    return this.save({ userId, key });
  }

  remove({ userId }: AccountPhotoOwnerInput): Promise<AccountPhotoSaveOutcome> {
    return this.save({ userId, key: null });
  }

  /** Steps 2 to 4: under the User row's lock, the key read is the one replaced. */
  private async save({
    userId,
    key,
  }: SavePhotoKeyInput): Promise<AccountPhotoSaveOutcome> {
    let locked: StoredAccountPhoto | undefined;
    let stored: StoredAccountPhoto | undefined;
    try {
      stored = await this.unitOfWork.run(async (tx) => {
        locked = await this.repository.lockKey({ userId, tx });
        if (locked) await this.repository.saveKey({ userId, key, tx });
        return locked;
      });
    } catch (error) {
      // A lost commit reply rejects too: the row, read again, says which it was.
      let current: StoredAccountPhoto | undefined;
      try {
        current = await this.repository.findKey({ userId });
      } catch (readError) {
        // Unknown: the row may name either file, so both stay for the runbook.
        this.photoLog.recordFileRemovalFailure({
          userId,
          after: 'save-unknown',
          errorName: readError instanceof Error ? readError.name : 'Error',
        });
        throw error;
      }
      if (current?.key !== key) {
        if (key) await this.removeFile({ userId, key, after: 'save-failed' });
        // A newer save replaced it after this one committed: the file it read is named by nothing.
        const read = locked?.key;
        if (
          read &&
          read !== current?.key &&
          isAccountPhotoKey({ userId, key: read })
        ) {
          await this.removeFile({ userId, key: read, after: 'replaced' });
        }
        throw error;
      }
      // Committed after all: the lock's read names the previous file.
      stored = locked ?? current;
    }
    if (!stored) {
      // Deleted meanwhile: nothing may stay under a deleted User's prefix.
      if (key) await this.removeFile({ userId, key, after: 'user-gone' });
      return { kind: 'gone' };
    }
    const previous = stored.key;
    // Only a file of this User's own: `image` once took any text.
    if (
      previous &&
      previous !== key &&
      isAccountPhotoKey({ userId, key: previous })
    ) {
      await this.removeFile({
        userId,
        key: previous,
        after: key ? 'replaced' : 'removed',
      });
    }
    const photoUrl = accountPhotoUrl({
      objectStorage: this.objectStorage,
      userId,
      key,
    });
    return { kind: 'saved', photoUrl };
  }

  /** Reported, never thrown: the save stands and the deletion's prefix clean-up catches it. */
  private async removeFile({
    userId,
    key,
    after,
  }: RemovePhotoFileInput): Promise<void> {
    try {
      await this.objectStorage.delete({ key });
    } catch (error) {
      this.photoLog.recordFileRemovalFailure({
        userId,
        after,
        errorName: error instanceof Error ? error.name : 'Error',
      });
    }
  }
}
