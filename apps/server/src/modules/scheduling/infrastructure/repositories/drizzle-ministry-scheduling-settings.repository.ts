import { ministry, ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, nowAsDate } from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import type {
  CreateMinistrySchedulingPartInput,
  GetMinistrySchedulingPartInput,
  ListMinistryDirectionsInput,
  ListServingMinistryIdsInput,
  MinistrySchedulingPart,
  MinistrySchedulingSettingsRepository,
  SaveMinistrySchedulingPartInput,
  SaveMinistrySchedulingSettingsInput,
  SetMinistryDefaultDirectionInput,
} from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type {
  DrizzleMinistrySchedulingSettingsRepositoryInput,
  MinistrySchedulingPartRow,
} from './drizzle-ministry-scheduling-settings.repository.types';
import { selectServingMinistryIds } from './serving-ministries';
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

const partColumns = {
  stopRequestedAt: ministrySchedulingSettings.stopRequestedAt,
  prepMinutes: ministrySchedulingSettings.prepMinutes,
  wrapUpMinutes: ministrySchedulingSettings.wrapUpMinutes,
};

function toPart({
  stopRequestedAt,
  ...minutes
}: MinistrySchedulingPartRow): MinistrySchedulingPart {
  return {
    ...minutes,
    stopRequestedAt: stopRequestedAt
      ? fromDate({ date: stopRequestedAt })
      : null,
  };
}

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

  async getPart({
    churchId,
    ministryId,
    tx,
  }: GetMinistrySchedulingPartInput): Promise<
    MinistrySchedulingPart | undefined
  > {
    // list-order: one row, by the primary key
    const [row] = await getClient({ db: this.db, tx })
      .select(partColumns)
      .from(ministrySchedulingSettings)
      .where(
        and(
          eq(ministrySchedulingSettings.ministryId, ministryId),
          withChurchIsolation({ table: ministrySchedulingSettings, churchId }),
        ),
      );
    return row && toPart(row);
  }

  async savePart({
    churchId,
    ministryId,
    serving,
    prepMinutes,
    wrapUpMinutes,
    tx,
  }: SaveMinistrySchedulingPartInput): Promise<
    MinistrySchedulingPart | undefined
  > {
    const client = getClient({ db: this.db, tx });
    // Touched first, as `saveSettings` does: a way in holding the Ministry's
    // share lock finishes before the stop is saved, or sees it.
    const [owner] = await client
      .update(ministry)
      .set({ updatedAt: nowAsDate() })
      .where(
        and(
          eq(ministry.id, ministryId),
          withChurchIsolation({ table: ministry, churchId }),
        ),
      )
      .returning({ id: ministry.id });
    if (!owner) return undefined;
    const { stopRequestedAt: stopColumn } = ministrySchedulingSettings;
    const stopRequestedAt =
      serving === undefined
        ? undefined
        : serving
          ? null
          : sql`coalesce(${stopColumn}, ${nowAsDate()})`;
    if (
      stopRequestedAt === undefined &&
      prepMinutes === undefined &&
      wrapUpMinutes === undefined
    ) {
      return this.getPart({ churchId, ministryId, tx });
    }
    const [row] = await client
      .update(ministrySchedulingSettings)
      .set({ stopRequestedAt, prepMinutes, wrapUpMinutes })
      .where(eq(ministrySchedulingSettings.ministryId, ministryId))
      .returning(partColumns);
    return row && toPart(row);
  }

  listServing({
    churchId,
    ministryIds,
    tx,
  }: ListServingMinistryIdsInput): Promise<MinistryId[]> {
    const db = getClient({ db: this.db, tx });
    return selectServingMinistryIds({ db, churchId, ministryIds });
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
