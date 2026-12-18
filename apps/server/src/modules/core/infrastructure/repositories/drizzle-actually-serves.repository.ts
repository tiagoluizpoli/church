import { actuallyServes, eventTimeBlock, usuallyServes } from '@church/db';
import { and, eq, inArray } from 'drizzle-orm';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type {
  ActuallyServesBlockInput,
  ActuallyServesRepository,
  CopyUsuallyServesInput,
} from '../../domain/contracts/infrastructure/actually-serves.repository';
import type { DrizzleActuallyServesRepositoryInput } from './drizzle-actually-serves.repository.types';
import {
  getClient,
  lockActiveMinistries,
  withChurchIsolation,
} from './helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleActuallyServesRepository
  implements ActuallyServesRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleActuallyServesRepositoryInput) {
    this.db = db;
  }

  async copyUsual({
    churchId,
    eventTimeBlockIds,
    listServing,
    tx,
  }: CopyUsuallyServesInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const active = await lockActiveMinistries({ db, churchId });
    if (active.length === 0 || eventTimeBlockIds.length === 0) return;
    const activeIds = active.map(({ id }) => id as MinistryId);
    const serving = await listServing({ ministryIds: activeIds });
    if (serving.length === 0) return;

    await db
      .insert(actuallyServes)
      .select(
        // list-order: rows read into a write
        db
          .select({
            ministryId: usuallyServes.ministryId,
            eventTimeBlockId: eventTimeBlock.id,
            churchId: usuallyServes.churchId,
          })
          .from(usuallyServes)
          .innerJoin(
            eventTimeBlock,
            eq(
              eventTimeBlock.sourceTemplateTimeBlockId,
              usuallyServes.templateTimeBlockId,
            ),
          )
          .where(
            and(
              withChurchIsolation({ table: usuallyServes, churchId }),
              eq(usuallyServes.serves, true),
              inArray(usuallyServes.ministryId, serving),
              inArray(eventTimeBlock.id, eventTimeBlockIds),
            ),
          )
          // A usual-answer save waits for Open, which reads the same answers again.
          .for('share', { of: usuallyServes }),
      )
      .onConflictDoNothing();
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
