import {
  actuallyServes,
  eventTimeBlock,
  ministry,
  usuallyServes,
} from '@church/db';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  ActuallyServesBlockInput,
  ActuallyServesRepository,
  CopyUsuallyServesInput,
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

  async copyUsual({
    churchId,
    eventTimeBlockIds,
    tx,
  }: CopyUsuallyServesInput): Promise<void> {
    const db = getClient({ db: this.db, tx });
    const active = await db
      .select({ id: ministry.id })
      .from(ministry)
      .where(
        and(
          withChurchIsolation({ table: ministry, churchId }),
          isNull(ministry.deletedAt),
        ),
      )
      .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id))
      // Serializes with a concurrent archive (see `MinistryRepository.lockActive`).
      .for('share');
    if (active.length === 0 || eventTimeBlockIds.length === 0) return;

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
              inArray(
                usuallyServes.ministryId,
                active.map(({ id }) => id),
              ),
              inArray(eventTimeBlock.id, eventTimeBlockIds),
            ),
          )
          // A usual-answer save waits for Send, which reads the same answers again.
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
