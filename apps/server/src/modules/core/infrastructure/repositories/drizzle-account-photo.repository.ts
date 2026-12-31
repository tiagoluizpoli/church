import { user } from '@church/db';
import { eq } from 'drizzle-orm';
import type {
  AccountPhotoRepository,
  AccountPhotoUserInput,
  AccountPhotoUserTxInput,
  SaveAccountPhotoKeyInput,
  StoredAccountPhoto,
} from '../../domain/contracts/infrastructure/account-photo.repository';
import type { DrizzleAccountPhotoRepositoryInput } from './drizzle-account-photo.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleAccountPhotoRepository implements AccountPhotoRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleAccountPhotoRepositoryInput) {
    this.db = db;
  }

  async findKey({
    userId,
  }: AccountPhotoUserInput): Promise<StoredAccountPhoto | undefined> {
    const [row] = await this.db
      .select({ key: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    return row;
  }

  async lockKey({
    userId,
    tx,
  }: AccountPhotoUserTxInput): Promise<StoredAccountPhoto | undefined> {
    // The User row alone, as Account deletion's last lock: an upload holds no
    // other lock, so it never waits for one the deletion holds while holding this.
    const [row] = await getClient({ db: this.db, tx })
      .select({ key: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
      .for('no key update');
    return row;
  }

  async saveKey({ userId, key, tx }: SaveAccountPhotoKeyInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .update(user)
      .set({ image: key })
      .where(eq(user.id, userId));
  }
}
