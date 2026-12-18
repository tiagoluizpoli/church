import { ministry, ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { nowAsDate } from '@lunalabs/time';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type {
  CreateMinistrySchedulingPartInput,
  ListMinistryDirectionsInput,
  ListServingMinistryIdsInput,
  MinistrySchedulingSettingsRepository,
  SaveMinistrySchedulingSettingsInput,
  SetMinistryDefaultDirectionInput,
} from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { DrizzleMinistrySchedulingSettingsRepositoryInput } from './drizzle-ministry-scheduling-settings.repository.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  DefaultDirection,
  Ministry,
} from '@/modules/core/domain/entities/ministry';
import { mapMinistry } from '@/modules/core/infrastructure/mappers/ministry.mapper';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleMinistrySchedulingSettingsRepository
  implements MinistrySchedulingSettingsRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMinistrySchedulingSettingsRepositoryInput) {
    this.db = db;
  }

  async saveSettings({
    churchId,
    ministryId,
    changes,
    tx,
  }: SaveMinistrySchedulingSettingsInput): Promise<Ministry | undefined> {
    const client = getClient({ db: this.db, tx });
    const [owner] = await client
      .update(ministry)
      .set({ updatedAt: nowAsDate() })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      )
      .returning();
    if (!owner) return undefined;
    await client
      .insert(ministrySchedulingSettings)
      .values({ ministryId, churchId, ...changes })
      .onConflictDoUpdate({
        target: ministrySchedulingSettings.ministryId,
        set: changes,
      });
    return mapMinistry(owner);
  }

  async createPart({
    churchId,
    ministryId,
    serving,
    tx,
  }: CreateMinistrySchedulingPartInput): Promise<void> {
    await getClient({ db: this.db, tx })
      .insert(ministrySchedulingSettings)
      .values({
        ministryId,
        churchId,
        stopRequestedAt: serving ? null : nowAsDate(),
      });
  }

  async listServing({
    churchId,
    ministryIds,
    tx,
  }: ListServingMinistryIdsInput): Promise<MinistryId[]> {
    if (ministryIds.length === 0) return [];
    // list-order: no id column; ministry_id is the table's primary key
    const rows = await getClient({ db: this.db, tx })
      .select({ ministryId: ministrySchedulingSettings.ministryId })
      .from(ministrySchedulingSettings)
      .where(
        and(
          withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
          inArray(ministrySchedulingSettings.ministryId, ministryIds),
          isNull(ministrySchedulingSettings.stopRequestedAt),
        ),
      )
      .orderBy(asc(ministrySchedulingSettings.ministryId));
    return rows.map((row) => row.ministryId as MinistryId);
  }

  async listDirections({
    churchId,
    tx,
  }: ListMinistryDirectionsInput): Promise<Map<MinistryId, DefaultDirection>> {
    // list-order: rows read into a Map
    const rows = await getClient({ db: this.db, tx })
      .select({
        ministryId: ministrySchedulingSettings.ministryId,
        defaultDirection: ministrySchedulingSettings.defaultDirection,
      })
      .from(ministrySchedulingSettings)
      .where(
        and(
          withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
          eq(ministrySchedulingSettings.defaultDirection, 'all_in'),
        ),
      );
    return new Map(
      rows.map((row) => [row.ministryId as MinistryId, row.defaultDirection]),
    );
  }

  async setDefaultDirection({
    churchId,
    ministryId,
    defaultDirection,
    tx,
  }: SetMinistryDefaultDirectionInput): Promise<Ministry> {
    const owner = await this.saveSettings({
      churchId,
      ministryId,
      changes: { defaultDirection },
      tx,
    });
    if (!owner) throw new NotFoundError(`Ministry not found: ${ministryId}`);
    return owner;
  }
}
