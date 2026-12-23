import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { ChurchModule } from '../../entities/church-module';
import type { ModulesChangeClearance } from '@/modules/core/domain/services/modules/modules-change-clearance.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ListChurchModulesInput {
  churchId: ChurchId;
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** A Church where a turn-off may apply, and its place among them. */
export interface ChurchTurningOff {
  churchId: ChurchId;
  /** When its first one applies at the latest, exactly as the database keeps it. */
  firstLatestAt: string;
}

export interface ListChurchesTurningOffInput {
  /** Only a Church with a turn-off that may apply by then. */
  at: Instant;
  limit: number;
  /** The last one of the batch before; omitted for the first batch. */
  after?: ChurchTurningOff;
}

export interface SaveChurchModuleInput {
  churchId: ChurchId;
  module: string;
  /** Who the audit names. */
  actorId: UserId;
  /** Ties together the audit rows of one request or one run. */
  correlationId: string;
  at: Instant;
  /** Billing's answer to "before this Church's Modules change", in this `tx`. */
  clearance: ModulesChangeClearance;
  tx: TransactionContext;
}

/** Nobody is named when the User who asked for a waiting turn-off is gone. */
export interface SaveModuleOffInput
  extends Omit<SaveChurchModuleInput, 'actorId'> {
  actorId: UserId | null;
}

export interface SaveModuleTurnOffRequestInput extends SaveChurchModuleInput {
  appliesNotBefore: Instant;
  latestAt: Instant;
}

/**
 * Each Church's Modules, as stored. Every save runs after
 * `ChurchAccessRepository.lockChurch` in its `tx`, on a state read after that
 * lock, and writes its one audit row, except a turn-off that names nobody.
 * Every save requires the clearance of Billing's "before this Church's Modules
 * change" for the Church in that `tx`, and these saves are the only writes of
 * `church_module` (the module-writes guard, ADR-0029).
 */
export interface ChurchModuleRepository {
  /** The Church's records, by Module; a Module with none is off. */
  list(input: ListChurchModulesInput): Promise<ChurchModule[]>;
  /** The names of the Modules on in the Church, as stored now. */
  listOn(input: ListChurchModulesInput): Promise<string[]>;
  /**
   * Churches with a turn-off waiting that may apply at `at`, each once, in the
   * order they fall due.
   */
  listTurningOff(
    input: ListChurchesTurningOffInput,
  ): Promise<ChurchTurningOff[]>;
  /** Writes the record when there is none. */
  saveOn(input: SaveChurchModuleInput): Promise<void>;
  /** Writes no audit row when it names nobody: the User who asked for it is gone. */
  saveOff(input: SaveModuleOffInput): Promise<void>;
  /**
   * The turn-off waits from `at`, applies no earlier than `appliesNotBefore`
   * and no later than `latestAt`; the Module stays on.
   */
  saveTurnOffRequest(input: SaveModuleTurnOffRequestInput): Promise<void>;
  /** Nothing waits any more. Whether the Module is on isn't written. */
  saveTurnOffCancellation(input: SaveChurchModuleInput): Promise<void>;
}
