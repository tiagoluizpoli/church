import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  DefaultDirection,
  Ministry,
} from '@/modules/core/domain/entities/ministry';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** The Scheduling settings a save changes; a value left out keeps its saved one. */
export interface MinistrySchedulingSettingsChanges {
  defaultDirection?: DefaultDirection;
  eventGroupCatchAllName?: string | null;
}

export interface SaveMinistrySchedulingSettingsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  changes: MinistrySchedulingSettingsChanges;
  tx?: TransactionContext;
}

export interface ListMinistryDirectionsInput {
  churchId: ChurchId;
  tx?: TransactionContext;
}

export interface CreateMinistrySchedulingPartInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** False writes the part with its stop asked for at once. */
  serving: boolean;
  tx: TransactionContext;
}

export interface ListServingMinistryIdsInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx?: TransactionContext;
}

export interface SetMinistryDefaultDirectionInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  defaultDirection: DefaultDirection;
  tx?: TransactionContext;
}

/**
 * Scheduling's part of a Ministry: one row for every Ministry, archived
 * included. The Event group catch-all name is read and saved with the Event
 * groups.
 */
export interface MinistrySchedulingSettingsRepository {
  /** Writes a new Ministry's part, every setting at its default. */
  createPart(input: CreateMinistrySchedulingPartInput): Promise<void>;

  /** The given Ministries whose stop was never asked for, in id order. One statement. */
  listServing(input: ListServingMinistryIdsInput): Promise<MinistryId[]>;

  /** The Church's `all_in` Ministries, archived included; any other is `all_out`. */
  listDirections(
    input: ListMinistryDirectionsInput,
  ): Promise<Map<MinistryId, DefaultDirection>>;

  /**
   * Saves the given settings, touching the Ministry row first so concurrent
   * saves run one after another. Undefined, saving nothing, when the Ministry
   * is not the Church's.
   */
  saveSettings(
    input: SaveMinistrySchedulingSettingsInput,
  ): Promise<Ministry | undefined>;

  /** `NotFoundError` when the Ministry is not the Church's. */
  setDefaultDirection(
    input: SetMinistryDefaultDirectionInput,
  ): Promise<Ministry>;
}
