import { ministry, ministrySchedulingSettings } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { nowAsDate } from '@lunalabs/time';
import { and, eq, isNull } from 'drizzle-orm';
import type { MinistryId } from '../../domain/branded-ids';
import type {
  ListMinistryDirectionsInput,
  MinistrySchedulingSettingsRepository,
  SetMinistryDefaultDirectionInput,
} from '../../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type {
  DefaultDirection,
  Ministry,
} from '../../domain/entities/ministry';
import { mapMinistry } from '../mappers/ministry.mapper';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  DrizzleMinistrySchedulingSettingsRepositoryInput,
  SaveMinistrySchedulingSettingsInput,
} from './drizzle-ministry-scheduling-settings.repository.types';
import { getClient, withChurchIsolation } from './helpers';

/**
 * Saves a Ministry's Scheduling settings: touches the Ministry row first, as
 * the settings did when they lived on it, so concurrent saves run one after
 * another. Returns undefined, saving nothing, when the Ministry is not the
 * Church's.
 */
export async function saveMinistrySchedulingSettings({
  client,
  churchId,
  ministryId,
  changes,
}: SaveMinistrySchedulingSettingsInput) {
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
  return owner;
}

export class DrizzleMinistrySchedulingSettingsRepository
  implements MinistrySchedulingSettingsRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleMinistrySchedulingSettingsRepositoryInput) {
    this.db = db;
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
    const owner = await saveMinistrySchedulingSettings({
      client: getClient({ db: this.db, tx }),
      churchId,
      ministryId,
      changes: { defaultDirection },
    });
    if (!owner) throw new NotFoundError(`Ministry not found: ${ministryId}`);
    return mapMinistry(owner);
  }
}
