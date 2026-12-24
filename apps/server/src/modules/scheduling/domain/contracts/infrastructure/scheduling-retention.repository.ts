import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ModuleDataDeletionRows } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SchedulingRetentionChurchInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface DeleteSchedulingDataInput
  extends SchedulingRetentionChurchInput {
  /** The deletion instant: an Event whose end is at or before it has ended. */
  at: Instant;
}

/**
 * Scheduling's retention deletion (spec #1555, decision 4), its own statements
 * on its own tables only: every one names the Church in its own WHERE, also
 * where a join gives it already, and none goes through a save path that
 * touches a Core row.
 */
export interface SchedulingRetentionRepository {
  /**
   * Every Schedule lock of the Church in one statement: each participation,
   * past Cycles too, FOR NO KEY UPDATE, by Ministry, then Cycle, then id, the
   * order `lockMinistrySchedules` takes one Ministry's in.
   */
  lockSchedules(input: SchedulingRetentionChurchInput): Promise<void>;
  /**
   * Steps 1 to 14, in order: the Church's Scheduling rows go, but the empty
   * shells of the Events that haven't ended, and every Ministry's part goes
   * back to a new Ministry's. The rows each step removed, reset or added.
   */
  deleteChurchData(
    input: DeleteSchedulingDataInput,
  ): Promise<ModuleDataDeletionRows>;
  /**
   * The rows `deleteChurchData` would remove and reset at that instant, by its
   * step names; not the parts it adds. It writes nothing.
   */
  countChurchData(
    input: DeleteSchedulingDataInput,
  ): Promise<ModuleDataDeletionRows>;
}
