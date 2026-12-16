import { ministry, ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { nowAsDate } from '@lunalabs/time';
import { and, eq, isNull } from 'drizzle-orm';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type {
  ListMinistryDirectionsInput,
  MinistrySchedulingSettingsRepository,
  SaveMinistrySchedulingSettingsInput,
  SetMinistryDefaultDirectionInput,
} from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type {
  DefaultDirection,
  Ministry,
} from '../../domain/entities/ministry';
import { mapMinistry } from '../mappers/ministry.mapper';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type { DrizzleMinistrySchedulingSettingsRepositoryInput } from './drizzle-ministry-scheduling-settings.repository.types';
import { getClient, withChurchIsolation } from './helpers';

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
    // A row holds only values that differ from their defaults.
    await client
      .delete(ministrySchedulingSettings)
      .where(
        and(
          eq(ministrySchedulingSettings.ministryId, ministryId),
          eq(ministrySchedulingSettings.defaultDirection, 'all_out'),
          isNull(ministrySchedulingSettings.eventGroupCatchAllName),
        ),
      );
    return mapMinistry(owner);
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
