import { actuallyServes } from '@church/db';
import { and, eq } from 'drizzle-orm';
import type {
  ActuallyServesBlockInput,
  ActuallyServesRepository,
} from '../../domain/contracts/infrastructure/actually-serves.repository';
import type { DrizzleActuallyServesRepositoryInput } from './drizzle-actually-serves.repository.types';
import type { AnyDrizzleDb } from './drizzle-db.types';
import { getClient, withChurchIsolation } from './helpers';

export class DrizzleActuallyServesRepository
  implements ActuallyServesRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleActuallyServesRepositoryInput) {
    this.db = db;
  }

  async add({
    churchId,
    ministryId,
    eventTimeBlockId,
    tx,
  }: ActuallyServesBlockInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(actuallyServes)
      .values({ churchId, ministryId, eventTimeBlockId })
      .onConflictDoNothing();
  }

  async remove({
    churchId,
    ministryId,
    eventTimeBlockId,
    tx,
  }: ActuallyServesBlockInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .delete(actuallyServes)
      .where(
        and(
          eq(actuallyServes.ministryId, ministryId),
          eq(actuallyServes.eventTimeBlockId, eventTimeBlockId),
          withChurchIsolation({ table: actuallyServes, churchId }),
        ),
      );
  }
}
