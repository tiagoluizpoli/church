import { usuallyServes } from '@church/db';
import type {
  SetUsuallyServesInput,
  UsuallyServesRepository,
} from '../../domain/contracts/infrastructure/usually-serves.repository';
import type { DrizzleUsuallyServesRepositoryInput } from './drizzle-usually-serves.repository.types';
import { getClient } from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleUsuallyServesRepository implements UsuallyServesRepository {
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleUsuallyServesRepositoryInput) {
    this.db = db;
  }

  async set({
    churchId,
    ministryId,
    templateTimeBlockId,
    serves,
    tx,
  }: SetUsuallyServesInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(usuallyServes)
      .values({ churchId, ministryId, templateTimeBlockId, serves })
      .onConflictDoUpdate({
        target: [usuallyServes.ministryId, usuallyServes.templateTimeBlockId],
        set: { serves },
      });
  }
}
