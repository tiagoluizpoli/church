import type { UserId } from '../../branded-ids/user-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface AccountPhotoUserInput {
  userId: UserId;
}

export interface AccountPhotoUserTxInput {
  userId: UserId;
  tx: TransactionContext;
}

export interface SaveAccountPhotoKeyInput extends AccountPhotoUserTxInput {
  /** Null takes the photo away. */
  key: string | null;
}

/** What the User's `image` holds; absent when there is no such User. */
export interface StoredAccountPhoto {
  key: string | null;
}

/** The User's `image`, which holds the Account photo's key, never an address. */
export interface AccountPhotoRepository {
  findKey(
    input: AccountPhotoUserInput,
  ): Promise<StoredAccountPhoto | undefined>;
  /**
   * Locks the User row until the transaction ends, then reads the key, so two
   * saves of one User never both read the same key. Takes no other lock.
   */
  lockKey(
    input: AccountPhotoUserTxInput,
  ): Promise<StoredAccountPhoto | undefined>;
  saveKey(input: SaveAccountPhotoKeyInput): Promise<void>;
}
