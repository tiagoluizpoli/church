import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ModuleDataDeletionRows } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * A switchable Module's answer to the retention extension point (spec #1555,
 * decision 12): with one registered, its data is counted for deletion while
 * it is off. Its tables carry their `retention` marks beside their person-data
 * marks.
 */
export interface ModuleRetentionShare {
  /** The Module's prefix (`scheduling`). */
  readonly module: string;
}

export interface RetentionShareChurchInput {
  churchId: ChurchId;
  /** The deletion's transaction: the Church and calendar locks are held. */
  tx: TransactionContext;
}

export interface DeleteModuleDataInput extends RetentionShareChurchInput {
  /** The deletion instant: an Event that has ended by then is in the past. */
  at: Instant;
}

/**
 * The share's deletion (spec #1555, decision 4). Only the retention job calls
 * `lock` and `delete`, in one Church's transaction, after the Church and calendar locks, and
 * `delete` only once the rule, read again after `lock`, says "delete".
 */
export interface IModuleRetentionDeletionShare extends ModuleRetentionShare {
  /** The Module's own locks on the Church's data, before the rule is read again. */
  lock(input: RetentionShareChurchInput): Promise<void>;
  /** Deletes the Module's data for the Church, every statement scoped to it; no cascade counted. */
  delete(input: DeleteModuleDataInput): Promise<ModuleDataDeletionRows>;
  /** The rows `delete` would remove and reset, by its names, for `retention-status`: needs no lock, writes nothing. */
  count(input: DeleteModuleDataInput): Promise<ModuleDataDeletionRows>;
}
