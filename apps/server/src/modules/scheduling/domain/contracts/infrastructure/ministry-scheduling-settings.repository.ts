import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  DefaultDirection,
  Ministry,
} from '@/modules/core/domain/entities/ministry';
import type { MinistryWorkingMinutes } from '@/modules/core/domain/services/planning/running-time-block.types';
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

export interface ListMinistryWorkingMinutesInput {
  churchId: ChurchId;
  ministryIds: MinistryId[];
  tx?: TransactionContext;
}

export interface GetMinistrySchedulingPartInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx?: TransactionContext;
}

/** Scheduling's part of a Ministry, as stored. */
export interface MinistrySchedulingPart {
  /** When a stop was asked for; null while serving. */
  stopRequestedAt: Instant | null;
  prepMinutes: number;
  wrapUpMinutes: number;
}

export interface SaveMinistrySchedulingPartInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** False asks for a stop now unless one was asked already; true clears it. */
  serving?: boolean;
  prepMinutes?: number;
  wrapUpMinutes?: number;
  tx?: TransactionContext;
}

export interface SetMinistryDefaultDirectionInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  defaultDirection: DefaultDirection;
  tx?: TransactionContext;
}

export interface ListUnavailabilityCyclesInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  now: Instant;
  tx?: TransactionContext;
}

/**
 * Scheduling's part of a Ministry. The app writes a row for every Ministry,
 * archived included, but nothing enforces it: a missing row reads as serving,
 * with Prep and Wrap-up 0. The Event group catch-all name is read and saved
 * with the Event groups.
 */
export interface MinistrySchedulingSettingsRepository {
  /** Writes a new Ministry's part, every setting at its default. */
  createPart(input: CreateMinistrySchedulingPartInput): Promise<void>;

  /**
   * The given Ministries of the Church whose stop was never asked for, a
   * missing row included, in id order. One statement.
   */
  listServing(input: ListServingMinistryIdsInput): Promise<MinistryId[]>;

  /**
   * The Prep and Wrap-up of the given Ministries of the Church that have a row,
   * in id order. One statement.
   */
  listWorkingMinutes(
    input: ListMinistryWorkingMinutesInput,
  ): Promise<MinistryWorkingMinutes[]>;

  /**
   * The Ministry's part; a missing row reads as serving, with Prep and Wrap-up
   * 0. Undefined when the Ministry is not the Church's.
   */
  getPart(
    input: GetMinistrySchedulingPartInput,
  ): Promise<MinistrySchedulingPart | undefined>;

  /**
   * Saves the given values, touching the Ministry row first as `saveSettings`
   * does, and writes a missing row. Undefined, saving nothing, when the
   * Ministry is not the Church's.
   */
  savePart(
    input: SaveMinistrySchedulingPartInput,
  ): Promise<MinistrySchedulingPart | undefined>;

  /** Cycles where a "can't make it" answer holds one of the Ministry's unended Shifts. */
  listUnavailabilityCycles(
    input: ListUnavailabilityCyclesInput,
  ): Promise<CycleId[]>;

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
